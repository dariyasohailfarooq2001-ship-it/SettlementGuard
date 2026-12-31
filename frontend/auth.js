
const API = window.API_BASE_URL ||
    "https://settlementguard-1g5i.onrender.com";

let resetToken = "";
let resetEmail = "";

const message = document.getElementById("authMessage");


// =====================================================
// MESSAGE HANDLING
// =====================================================

function showMessage(text, isError = false) {
    if (message) {
        message.textContent = text;
        message.style.color = isError ? "#dc2626" : "#0891b2";
    }
}


// =====================================================
// API REQUEST
// =====================================================

async function apiRequest(endpoint, data) {

    let response;

    try {
        response = await fetch(`${API}${endpoint}`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(data)
        });

    } catch (error) {
        throw new Error(
            "Unable to connect to server. Please try again."
        );
    }

    let result;

    try {
        result = await response.json();
    } catch {
        throw new Error(
            "Server response invalid. Please try again."
        );
    }

    if (!response.ok) {
        throw new Error(
            result.detail ||
            result.message ||
            "Request failed"
        );
    }

    return result;
}


// =====================================================
// FORM VISIBILITY
// =====================================================

function hideAllForms() {

    [
        "loginForm",
        "signupForm",
        "forgotEmailForm",
        "verifyOtpForm",
        "resetPasswordForm"
    ].forEach(id => {

        const form = document.getElementById(id);

        if (form) {
            form.style.display = "none";
        }
    });

    const googleSection =
        document.getElementById("googleLoginSection");

    if (googleSection) {
        googleSection.style.display = "none";
    }
}


function showLogin() {

    hideAllForms();

    const loginForm = document.getElementById("loginForm");
    const authTabs = document.getElementById("authTabs");
    const loginTab = document.getElementById("loginTab");
    const signupTab = document.getElementById("signupTab");
    const googleSection =
        document.getElementById("googleLoginSection");

    if (loginForm) loginForm.style.display = "block";
    if (authTabs) authTabs.style.display = "flex";

    if (loginTab) loginTab.classList.add("active");
    if (signupTab) signupTab.classList.remove("active");

    if (googleSection) {
        googleSection.style.display = "block";
    }

    showMessage("");
}


function showSignup() {

    hideAllForms();

    const signupForm = document.getElementById("signupForm");
    const authTabs = document.getElementById("authTabs");
    const signupTab = document.getElementById("signupTab");
    const loginTab = document.getElementById("loginTab");

    if (signupForm) signupForm.style.display = "block";
    if (authTabs) authTabs.style.display = "flex";

    if (signupTab) signupTab.classList.add("active");
    if (loginTab) loginTab.classList.remove("active");

    showMessage("");
}


function showForgotPassword() {

    hideAllForms();

    const forgotForm =
        document.getElementById("forgotEmailForm");

    const authTabs =
        document.getElementById("authTabs");

    if (forgotForm) forgotForm.style.display = "block";
    if (authTabs) authTabs.style.display = "none";

    showMessage("");
}


// =====================================================
// SAVE LOGIN DETAILS
// =====================================================

function saveLogin(result) {

    if (!result.access_token) {
        throw new Error(
            "Access token was not returned by server."
        );
    }

    localStorage.setItem(
        "access_token",
        result.access_token
    );

    if (result.full_name) {
        localStorage.setItem(
            "full_name",
            result.full_name
        );
    }
}


// =====================================================
// SIGNUP
// =====================================================

const signupForm =
    document.getElementById("signupForm");

if (signupForm) {

    signupForm.addEventListener("submit", async function(event) {

        event.preventDefault();

        showMessage("Creating account...");

        const data = {
            full_name: document.getElementById("signupName").value.trim(),
            email: document.getElementById("signupEmail").value.trim(),
            password: document.getElementById("signupPassword").value
        };

        try {

            const result = await apiRequest(
                "/api/signup",
                data
            );

            saveLogin(result);

            showMessage(
                "Account created successfully! Redirecting..."
            );

            window.location.href = "index.html";

        } catch (error) {

            showMessage(error.message, true);

        }
    });
}


// =====================================================
// NORMAL LOGIN
// =====================================================

const loginForm =
    document.getElementById("loginForm");

if (loginForm) {

    loginForm.addEventListener("submit", async function(event) {

        event.preventDefault();

        showMessage("Logging in...");

        const data = {
            email: document.getElementById("loginEmail").value.trim(),
            password: document.getElementById("loginPassword").value
        };

        try {

            const result = await apiRequest(
                "/api/login",
                data
            );

            saveLogin(result);

            showMessage(
                "Login successful! Redirecting..."
            );

            window.location.href = "index.html";

        } catch (error) {

            showMessage(error.message, true);

        }
    });
}


// =====================================================
// GOOGLE SIGN-IN
// =====================================================

async function handleGoogleCredential(response) {

    if (!response || !response.credential) {

        showMessage(
            "Google authentication failed.",
            true
        );

        return;
    }

    showMessage("Verifying Google account...");

    try {

        const result = await apiRequest(
            "/api/google-login",
            {
                credential: response.credential
            }
        );

        saveLogin(result);

        showMessage(
            "Google login successful! Redirecting..."
        );

        window.location.href = "index.html";

    } catch (error) {

        console.error(
            "Google login error:",
            error
        );

        showMessage(error.message, true);

    }
}

window.handleGoogleCredential = handleGoogleCredential;


// =====================================================
// FORGOT PASSWORD - SEND OTP
// =====================================================

const forgotEmailForm =
    document.getElementById("forgotEmailForm");

if (forgotEmailForm) {

    forgotEmailForm.addEventListener("submit", async function(event) {

        event.preventDefault();

        resetEmail =
            document.getElementById("forgotEmail").value.trim();

        showMessage("Sending OTP...");

        try {

            const result = await apiRequest(
                "/api/forgot-password",
                {
                    email: resetEmail
                }
            );

            hideAllForms();

            const verifyForm =
                document.getElementById("verifyOtpForm");

            if (verifyForm) {
                verifyForm.style.display = "block";
            }

            showMessage(
                result.message ||
                "OTP sent. Check your email."
            );

        } catch (error) {

            showMessage(error.message, true);

        }
    });
}


// =====================================================
// VERIFY OTP
// =====================================================

const verifyOtpForm =
    document.getElementById("verifyOtpForm");

if (verifyOtpForm) {

    verifyOtpForm.addEventListener("submit", async function(event) {

        event.preventDefault();

        const otp =
            document.getElementById("otpInput").value.trim();

        showMessage("Verifying OTP...");

        try {

            const result = await apiRequest(
                "/api/verify-otp",
                {
                    email: resetEmail,
                    otp: otp
                }
            );

            if (!result.reset_token) {
                throw new Error(
                    "Reset token was not returned by server."
                );
            }

            resetToken = result.reset_token;

            hideAllForms();

            const resetForm =
                document.getElementById("resetPasswordForm");

            if (resetForm) {
                resetForm.style.display = "block";
            }

            showMessage(
                "OTP verified! Create your new password."
            );

        } catch (error) {

            showMessage(error.message, true);

        }
    });
}


// =====================================================
// RESET PASSWORD
// =====================================================

const resetPasswordForm =
    document.getElementById("resetPasswordForm");

if (resetPasswordForm) {

    resetPasswordForm.addEventListener("submit", async function(event) {

        event.preventDefault();

        const newPassword =
            document.getElementById("newPassword").value;

        const confirmPassword =
            document.getElementById("confirmPassword").value;

        if (newPassword !== confirmPassword) {

            showMessage(
                "Passwords do not match!",
                true
            );

            return;
        }

        showMessage("Updating password...");

        try {

            const result = await apiRequest(
                "/api/reset-password",
                {
                    reset_token: resetToken,
                    new_password: newPassword
                }
            );

            resetToken = "";
            resetEmail = "";

            resetPasswordForm.reset();

            showMessage(
                result.message ||
                "Password reset successful! Please login."
            );

            setTimeout(showLogin, 2500);

        } catch (error) {

            showMessage(error.message, true);

        }
    });
}
