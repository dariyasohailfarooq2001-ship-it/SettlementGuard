
// SETTLEMENTGUARD API CONFIGURATION
const API = "http://127.0.0.1:8001";

// AUTHENTICATION HEADERS
function getAuthHeaders() {
    const token = localStorage.getItem("access_token");

    if (!token) {
        window.location.href = "login.html";
        return {};
    }

    return {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
    };
}

// LOGOUT
function logout() {
    localStorage.removeItem("access_token");
    localStorage.removeItem("full_name");
    window.location.href = "login.html";
}

// COMMON API REQUEST
async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            ...getAuthHeaders(),
            ...(options.headers || {})
        }
    });

    if (response.status === 401) {
        logout();
        throw new Error("Session expired. Please login again.");
    }

    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.detail || "Something went wrong");
    }

    return response.json();
}

// DASHBOARD STATISTICS
async function loadDashboard() {
    try {
        const data = await apiRequest(`${API}/api/dashboard`);

        document.getElementById("totalTrades").textContent =
            data.total ?? 0;

        document.getElementById("matchedTrades").textContent =
            data.matched ?? 0;

        document.getElementById("mismatchedTrades").textContent =
            data.mismatched ?? 0;

        document.getElementById("settledTrades").textContent =
            data.settled ?? 0;

    } catch (error) {
        console.error("Dashboard:", error.message);
    }
}

// TRADES TABLE
async function loadTrades() {
    try {
        const trades = await apiRequest(`${API}/api/trades`);
        const table = document.getElementById("tradeTable");

        if (!table) return;

        table.innerHTML = "";

        if (!Array.isArray(trades) || trades.length === 0) {
            table.innerHTML =
                `<tr><td colspan="8">No trades found</td></tr>`;
            return;
        }

        trades.forEach(trade => {
            const row = table.insertRow();

            const values = [
                trade.trade_id,
                trade.buyer_name,
                trade.seller_name,
                trade.stock_name,
                `${trade.buyer_quantity} / ${trade.seller_quantity}`,
                `${trade.buyer_price} / ${trade.seller_price}`,
                trade.trade_status
            ];

            values.forEach(value => {
                const cell = row.insertCell();
                cell.textContent = value ?? "-";
            });

            const actionCell = row.insertCell();

            if (
                trade.payment_status === "COMPLETED" ||
                trade.trade_status === "SETTLED"
            ) {
                actionCell.textContent = "Settled";

            } else if (trade.trade_status === "MATCHED") {
                const button = document.createElement("button");

                button.textContent = "Settle";

                button.addEventListener("click", () => {
                    settleTrade(trade.trade_id);
                });

                actionCell.appendChild(button);

            } else {
                actionCell.textContent = "Not Eligible";
            }
        });

        // Refresh charts
        if (typeof window.loadCharts === "function") {
            window.loadCharts();
        }

    } catch (error) {
        console.error("Trades:", error.message);

        const table = document.getElementById("tradeTable");

        if (table) {
            table.innerHTML =
                `<tr><td colspan="8">Unable to load trades. Please refresh.</td></tr>`;
        }
    }
}

// AUDIT LOGS
async function loadAuditLogs() {
    try {
        const logs = await apiRequest(`${API}/api/audit-logs`);
        const table = document.getElementById("auditTable");

        if (!table) return;

        table.innerHTML = "";

        if (!Array.isArray(logs) || logs.length === 0) {
            table.innerHTML =
                `<tr><td colspan="5">No audit logs found</td></tr>`;
            return;
        }

        logs.forEach(log => {
            const row = table.insertRow();

            const date = log.created_at
                ? new Date(log.created_at).toLocaleString("en-IN")
                : "-";

            [
                log.log_id,
                log.trade_id,
                log.action,
                log.details || "-",
                date
            ].forEach(value => {
                const cell = row.insertCell();
                cell.textContent = value ?? "-";
            });
        });

    } catch (error) {
        console.error("Audit logs:", error.message);

        const table = document.getElementById("auditTable");

        if (table) {
            table.innerHTML =
                `<tr><td colspan="5">Unable to load audit logs.</td></tr>`;
        }
    }
}

// OPEN TRADE FORM
function openTradeForm() {
    const form = document.getElementById("tradeForm");

    if (form) {
        form.style.display = "block";
        form.scrollIntoView({ behavior: "smooth" });
    }
}

// CLOSE TRADE FORM
function closeTradeForm() {
    const form = document.getElementById("tradeForm");

    if (form) {
        form.style.display = "none";
    }
}

// ADD NEW TRADE
const newTradeForm = document.getElementById("newTradeForm");

if (newTradeForm) {
    newTradeForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        const data = {
            buyer_name: document.getElementById("buyer").value.trim(),
            seller_name: document.getElementById("seller").value.trim(),
            stock_name: document.getElementById("stock").value.trim(),
            buyer_quantity: Number(document.getElementById("buyerQty").value),
            seller_quantity: Number(document.getElementById("sellerQty").value),
            buyer_price: Number(document.getElementById("buyerPrice").value),
            seller_price: Number(document.getElementById("sellerPrice").value)
        };

        try {
            const result = await apiRequest(`${API}/api/trades`, {
                method: "POST",
                body: JSON.stringify(data)
            });

            alert(`Trade added successfully! Status: ${result.status}`);

            this.reset();
            closeTradeForm();

            await Promise.all([
                loadDashboard(),
                loadTrades(),
                loadAuditLogs()
            ]);

        } catch (error) {
            alert(error.message);
        }
    });
}

// SETTLE TRADE
async function settleTrade(id) {
    const confirmed = confirm(
        `Are you sure you want to settle Trade #${id}?`
    );

    if (!confirmed) return;

    try {
        const result = await apiRequest(
            `${API}/api/trades/${id}/settle`,
            {
                method: "PATCH"
            }
        );

        if (result.success) {
            alert("Settlement completed successfully!");
        } else {
            alert("Trade could not be settled.");
        }

        await Promise.all([
            loadDashboard(),
            loadTrades(),
            loadAuditLogs()
        ]);

    } catch (error) {
        alert(error.message);
    }
}

// TRADE SEARCH
const tradeSearch = document.getElementById("tradeSearch");

if (tradeSearch) {
    tradeSearch.addEventListener("input", function() {
        const query = this.value.toLowerCase();

        document.querySelectorAll("#tradeTable tr").forEach(row => {
            row.style.display =
                row.textContent.toLowerCase().includes(query)
                    ? ""
                    : "none";
        });
    });
}

// INITIAL DASHBOARD LOAD
if (localStorage.getItem("access_token")) {
    loadDashboard();
    loadTrades();
    loadAuditLogs();
} else {
    window.location.href = "login.html";
}
