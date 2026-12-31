
// ==========================================
// SETTLEMENTGUARD API CONFIGURATION
// ==========================================

const API = window.API_BASE_URL ||
    "https://settlementguard-1g5i.onrender.com";

// ==========================================
// AUTHENTICATION
// ==========================================

function getAuthHeaders() {
    const token = localStorage.getItem("access_token");

    if (!token) {
        window.location.href = "login.html";
        throw new Error("Please login first.");
    }

    return {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
    };
}

// ==========================================
// LOGOUT
// ==========================================

function logout() {
    localStorage.removeItem("access_token");
    localStorage.removeItem("full_name");
    window.location.href = "login.html";
}

// ==========================================
// COMMON API REQUEST
// ==========================================

async function apiRequest(url, options = {}) {
    const headers = {
        ...getAuthHeaders(),
        ...(options.headers || {})
    };

    const response = await fetch(url, {
        ...options,
        headers
    });

    if (response.status === 401 || response.status === 403) {
        logout();
        throw new Error("Session expired. Please login again.");
    }

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(
            result.detail || `Request failed: ${response.status}`
        );
    }

    return result;
}

// ==========================================
// DASHBOARD STATISTICS
// ==========================================

async function loadDashboard() {
    try {
        const trades = await apiRequest(`${API}/api/trades`);

        if (!Array.isArray(trades)) {
            throw new Error("Invalid trades response from server.");
        }

        const total = trades.length;

        const matched = trades.filter(
            trade => trade.trade_status === "MATCHED"
        ).length;

        const mismatched = trades.filter(
            trade => trade.trade_status === "MISMATCHED"
        ).length;

        const settled = trades.filter(
            trade =>
                trade.payment_status === "COMPLETED" &&
                trade.share_transfer_status === "COMPLETED"
        ).length;

        document.getElementById("totalTrades").textContent = total;
        document.getElementById("matchedTrades").textContent = matched;
        document.getElementById("mismatchedTrades").textContent = mismatched;
        document.getElementById("settledTrades").textContent = settled;

    } catch (error) {
        console.error("Dashboard loading error:", error.message);
    }
}

// ==========================================
// TRADES TABLE
// ==========================================

async function loadTrades() {
    const table = document.getElementById("tradeTable");

    if (!table) return;

    try {
        const trades = await apiRequest(`${API}/api/trades`);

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

            const isSettled =
                trade.payment_status === "COMPLETED" &&
                trade.share_transfer_status === "COMPLETED";

            if (isSettled) {
                actionCell.textContent = "Settled";

            } else if (trade.trade_status === "MATCHED") {
                const button = document.createElement("button");

                button.textContent = "Settle";
                button.type = "button";

                button.addEventListener("click", () => {
                    settleTrade(trade.trade_id);
                });

                actionCell.appendChild(button);

            } else {
                actionCell.textContent = "Not Eligible";
            }
        });

        // Refresh charts if available
        if (typeof window.loadCharts === "function") {
            window.loadCharts();
        }

    } catch (error) {
        console.error("Trades loading error:", error.message);

        table.innerHTML =
            `<tr><td colspan="8">Unable to load trades. Please refresh.</td></tr>`;
    }
}

// ==========================================
// AUDIT LOGS
// ==========================================

async function loadAuditLogs() {
    const table = document.getElementById("auditTable");

    if (!table) return;

    try {
        const logs = await apiRequest(`${API}/api/audit-logs`);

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

            const values = [
                log.log_id,
                log.trade_id,
                log.action,
                log.details || "-",
                date
            ];

            values.forEach(value => {
                const cell = row.insertCell();
                cell.textContent = value ?? "-";
            });
        });

    } catch (error) {
        console.error("Audit logs loading error:", error.message);

        table.innerHTML =
            `<tr><td colspan="5">Unable to load audit logs.</td></tr>`;
    }
}

// ==========================================
// OPEN AND CLOSE TRADE FORM
// ==========================================

function openTradeForm() {
    const form = document.getElementById("tradeForm");

    if (form) {
        form.style.display = "block";
        form.scrollIntoView({ behavior: "smooth" });
    }
}

function closeTradeForm() {
    const form = document.getElementById("tradeForm");

    if (form) {
        form.style.display = "none";
    }
}

// ==========================================
// ADD NEW TRADE
// ==========================================

const newTradeForm = document.getElementById("newTradeForm");

if (newTradeForm) {
    newTradeForm.addEventListener("submit", async function(event) {
        event.preventDefault();

        const data = {
            buyer_name: document.getElementById("buyer").value.trim(),
            seller_name: document.getElementById("seller").value.trim(),
            stock_name: document.getElementById("stock").value.trim(),

            buyer_quantity: Number(
                document.getElementById("buyerQty").value
            ),

            seller_quantity: Number(
                document.getElementById("sellerQty").value
            ),

            buyer_price: Number(
                document.getElementById("buyerPrice").value
            ),

            seller_price: Number(
                document.getElementById("sellerPrice").value
            )
        };

        try {
            const result = await apiRequest(`${API}/api/trades`, {
                method: "POST",
                body: JSON.stringify(data)
            });

            alert(
                `Trade added successfully! Status: ${
                    result.trade_status || result.status || "Saved"
                }`
            );

            this.reset();
            closeTradeForm();

            await Promise.all([
                loadDashboard(),
                loadTrades(),
                loadAuditLogs()
            ]);

        } catch (error) {
            console.error("Add trade error:", error);
            alert(error.message);
        }
    });
}

// ==========================================
// SETTLE TRADE
// ==========================================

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

        alert(
            result.message || "Settlement request completed."
        );

        await Promise.all([
            loadDashboard(),
            loadTrades(),
            loadAuditLogs()
        ]);

    } catch (error) {
        console.error("Settlement error:", error);
        alert(error.message);
    }
}

// ==========================================
// TRADE SEARCH
// ==========================================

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

// ==========================================
// INITIAL DASHBOARD LOAD
// ==========================================

if (localStorage.getItem("access_token")) {
    loadDashboard();
    loadTrades();
    loadAuditLogs();
} else {
    window.location.href = "login.html";
}
