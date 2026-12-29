
const API = "http://127.0.0.1:8001";

let resetToken = "";
let resetEmail = "";

const message = document.getElementById("authMessage");

// Hide all forms
function hideAllForms() {
    [
        "loginForm",
        "signupForm",
        "forgotEmailForm",
        "verifyOtpForm",
        "resetPasswordForm"
    ].forEach(id => {
        document.getElementById(id).style.display = "none";
    });

    const googleSection = document.getElementById("googleLoginSection");
    if (googleSection) {
        googleSection.style.display = "none";
    }
}

// Login screen
function showLogin() {
    hideAllForms();

    document.getElementById("loginForm").style.display = "block";
    document.getElementById("authTabs").style.display = "flex";

    document.getElementById("loginTab").classList.add("active");
    document.getElementById("signupTab").classList.remove("active");

    const googleSection = document.getElementById("googleLoginSection");
    if (googleSection) {
        googleSection.style.display = "block";
    }

    message.textContent = "";
}

// Signup screen
function showSignup() {
    hideAllForms();

    document.getElementById("signupForm").style.display = "block";
    document.getElementById("authTabs").style.display = "flex";

    document.getElementById("signupTab").classList.add("active");
    document.getElementById("loginTab").classList.remove("active");

    message.textContent = "";
}

// Forgot password screen
function showForgotPassword() {
    hideAllForms();

    document.getElementById("forgotEmailForm").style.display = "block";
    document.getElementById("authTabs").style.display = "none";

    message.textContent = "";
}

// Signup
document.getElementById("signupForm").addEventListener("submit", async function(event) {
    event.preventDefault();

    message.textContent = "Creating account...";

    const data = {
        full_name: document.getElementById("signupName").value.trim(),
        email: document.getElementById("signupEmail").value.trim(),
        password: document.getElementById("signupPassword").value
    };

    try {
        const response = await fetch(`${API}/api/signup`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data)
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.detail || "Signup failed");
        }

        localStorage.setItem("access_token", result.access_token);

        if (result.full_name) {
            localStorage.setItem("full_name", result.full_name);
        }

        message.textContent = "Account created successfully! Redirecting...";
        window.location.href = "index.html";

    } catch (error) {
        message.textContent = error.message;
    }
});

// Normal Login
document.getElementById("loginForm").addEventListener("submit", async function(event) {
    event.preventDefault();

    message.textContent = "Logging in...";

    const data = {
        email: document.getElementById("loginEmail").value.trim(),
        password: document.getElementById("loginPassword").value
    };

    try {
        const response = await fetch(`${API}/api/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data)
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.detail || "Login failed");
        }

        localStorage.setItem("access_token", result.access_token);
        localStorage.setItem("full_name", result.full_name);

        message.textContent = "Login successful! Redirecting...";
        window.location.href = "index.html";

    } catch (error) {
        message.textContent = error.message;
    }
});

// GOOGLE LOGIN
// Google Identity Services calls this function after user selects account.
async function handleGoogleCredential(response) {

    if (!response || !response.credential) {
        message.textContent = "Google authentication failed. Please try again.";
        return;
    }

    message.textContent = "Verifying Google account...";

    try {
        const apiResponse = await fetch(`${API}/api/google-login`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                credential: response.credential
            })
        });

        const result = await apiResponse.json();

        if (!apiResponse.ok) {
            throw new Error(result.detail || "Google login failed");
        }

        if (!result.access_token) {
            throw new Error("Access token was not returned by the server");
        }

        localStorage.setItem("access_token", result.access_token);

        if (result.full_name) {
            localStorage.setItem("full_name", result.full_name);
        }

        message.textContent = "Google login successful! Redirecting...";

        window.location.href = "index.html";

    } catch (error) {
        console.error("Google login error:", error);
        message.textContent = error.message;
    }
}

// Make callback globally available to Google Identity Services.
window.handleGoogleCredential = handleGoogleCredential;


// FORGOT PASSWORD - STEP 1: SEND OTP
document.getElementById("forgotEmailForm").addEventListener("submit", async function(event) {
    event.preventDefault();

    resetEmail = document.getElementById("forgotEmail").value.trim();

    message.textContent = "Sending OTP...";

    try {
        const response = await fetch(`${API}/api/forgot-password`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: resetEmail })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.detail || "Unable to send OTP");
        }

        hideAllForms();

        document.getElementById("verifyOtpForm").style.display = "block";

        message.textContent = result.message || "OTP sent. Check your email.";

    } catch (error) {
        message.textContent = error.message;
    }
});


// FORGOT PASSWORD - STEP 2: VERIFY OTP
document.getElementById("verifyOtpForm").addEventListener("submit", async function(event) {
    event.preventDefault();

    const otp = document.getElementById("otpInput").value.trim();

    message.textContent = "Verifying OTP...";

    try {
        const response = await fetch(`${API}/api/verify-otp`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                email: resetEmail,
                otp: otp
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.detail || "OTP verification failed");
        }

        if (!result.reset_token) {
            throw new Error("Reset token was not returned by the server");
        }

        resetToken = result.reset_token;

        hideAllForms();

        document.getElementById("resetPasswordForm").style.display = "block";

        message.textContent = "OTP verified! Create your new password.";

    } catch (error) {
        message.textContent = error.message;
    }
});


// FORGOT PASSWORD - STEP 3: RESET PASSWORD
document.getElementById("resetPasswordForm").addEventListener("submit", async function(event) {
    event.preventDefault();

    const newPassword = document.getElementById("newPassword").value;
    const confirmPassword = document.getElementById("confirmPassword").value;

    if (newPassword !== confirmPassword) {
        message.textContent = "Passwords do not match!";
        return;
    }

    message.textContent = "Updating password...";

    try {
        const response = await fetch(`${API}/api/reset-password`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                reset_token: resetToken,
                new_password: newPassword
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.detail || "Password reset failed");
        }

        resetToken = "";

        document.getElementById("resetPasswordForm").reset();

        message.textContent = result.message || "Password reset successful! Please login.";

        setTimeout(() => {
            showLogin();
        }, 2500);

    } catch (error) {
        message.textContent = error.message;
    }
});
