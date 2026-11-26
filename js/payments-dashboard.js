import { supabase } from "./supabaseClient.js";
const paymentsContainer = document.getElementById("paymentsContainer");
async function loadPayments() {
  if (!paymentsContainer) return;
  paymentsContainer.innerHTML = `
        <div class="loading-state">
            <i class="fa-solid fa-spinner fa-spin"></i>
            <p>Loading payment requests...</p>
        </div>
    `;
  try {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user) {
      window.location.href = "login.html";
      return;
    }
    const { data: payments, error } = await supabase
      .from("payments")
      .select(
        `
                id,
                album_id,
                amount,
                currency,
                status,
                receipt_type,
                payment_method,
                selected_photos,
                created_at,
                albums (
                    id,
                    name
                )
            `,
      )
      .eq("status", "pending")
      .eq("user_id", user.id)
      .order("created_at", {
        ascending: false,
      });
    if (error) {
      throw error;
    }
    if (!payments || payments.length === 0) {
      paymentsContainer.innerHTML = `
                <div class="empty-state">
                    <i class="fa-regular fa-inbox"></i>
                    <p>No pending payment requests.</p>
                    <small>Payment requests will appear here when customers submit payments.</small>
                </div>
            `;
      return;
    }
    paymentsContainer.innerHTML = payments
      .map((payment) => {
        const photoCount = Array.isArray(payment.selected_photos)
          ? payment.selected_photos.length
          : 0;
        const createdAt = new Date(payment.created_at);
        const daysAgo = Math.floor(
          (Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24),
        );
        const timeString =
          daysAgo === 0
            ? "Today"
            : daysAgo === 1
              ? "Yesterday"
              : `${daysAgo} days ago`;
        return `
                    <div class="payment-request-card pending">
                        <div class="payment-request-header">
                            <div class="payment-title">
                                <h3>${escapeHtml(
                                  payment.albums?.name || "Unknown Album",
                                )}</h3>
                                <span class="payment-badge pending">
                                    <i class="fa-solid fa-clock"></i>
                                    Pending Verification
                                </span>
                            </div>
                            <div class="payment-amount">
                                <strong>${Number(
                                  payment.amount,
                                ).toLocaleString()}</strong>
                                <span>${escapeHtml(payment.currency)}</span>
                            </div>
                        </div>
                        <div class="payment-details">
                            <div class="detail">
                                <span class="label">
                                    <i class="fa-regular fa-images"></i>
                                    Photos Selected
                                </span>
                                <span class="value">${photoCount} photo${photoCount !== 1 ? "s" : ""}</span>
                            </div>
                            <div class="detail">
                                <span class="label">
                                    <i class="fa-regular fa-calendar"></i>
                                    Submitted
                                </span>
                                <span class="value">${timeString}</span>
                            </div>
                            <div class="detail">
                                <span class="label">
                                    <i class="fa-solid fa-money-bill"></i>
                                    Method
                                </span>
                                <span class="value">${escapeHtml(
                                  payment.payment_method || "Bank Transfer",
                                )}</span>
                            </div>
                        </div>
                        <div class="payment-actions">
                            ${payment.receipt_type ? `<button type="button" class="receipt-btn" data-payment-id="${payment.id}">Download receipt</button>` : "<span>No receipt attached</span>"}
                            <button type="button" class="reject-payment-btn" data-payment-id="${payment.id}">Reject</button>
                            <button
                                class="approve-payment-btn"
                                data-payment-id="${payment.id}"
                                title="Confirm you received this payment"
                            >
                                <i class="fa-solid fa-check"></i>
                                Accept payment
                            </button>
                        </div>
                    </div>
                `;
      })
      .join("");
    document.querySelectorAll(".approve-payment-btn").forEach((button) => {
      button.addEventListener("click", () =>
        approvePayment(button.dataset.paymentId, button),
      );
    });
    paymentsContainer.querySelectorAll(".reject-payment-btn").forEach(button => {
      button.onclick = () => approvePayment(button.dataset.paymentId, button, "failed");
    });
    paymentsContainer.querySelectorAll(".receipt-btn").forEach(button => {
      button.onclick = async () => {
        const {data, error} = await supabase.from("payments").select("receipt_type,receipt_data")
          .eq("id",button.dataset.paymentId).eq("user_id",user.id).single();
        if (error || !data?.receipt_data) return alert("Could not retrieve this receipt.");
        const bytes = Uint8Array.from(atob(data.receipt_data), c => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], {type: "application/octet-stream"}));
        const link = document.createElement("a");
        link.href = url;
        link.download = "transfer-receipt." + ({"application/pdf":"pdf","image/png":"png","image/jpeg":"jpg"}[data.receipt_type] || "bin");
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      };
    });
  } catch (error) {
    console.error("Could not load payments:", error);
    paymentsContainer.innerHTML = `
            <div class="error-state">
                <i class="fa-solid fa-exclamation-circle"></i>
                <p>Could not load payment requests.</p>
                <small>${error.message || "Please try again later."}</small>
            </div>
        `;
  }
}
async function approvePayment(paymentId, button, status = "paid") {
  if (!button) {
    button = document.querySelector(`[data-payment-id="${paymentId}"]`);
  }
  const confirmed = confirm(
    status === "failed" ? "Reject this transfer request?" :
    "⚠️  Before marking as paid, please confirm:\n\n✓ You verified the bank transfer\n✓ Amount matches the request\n✓ Payment is from the customer\n\nContinue?",
  );
  if (!confirmed) {
    return;
  }
  if (button) {
    button.disabled = true;
    button.innerHTML = `
            <i class="fa-solid fa-spinner fa-spin"></i>
            Confirming...
        `;
  }
  try {
    const { error } = await supabase
      .from("payments")
      .update({
        status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", paymentId)
      .eq("status", "pending").select("id").single();
    if (error) {
      throw error;
    }
    alert(status === "paid" ? "Payment accepted." : "Payment rejected.");
    await loadPayments();
  } catch (error) {
    console.error("Payment approval error:", error);
    alert(
      "❌ Could not confirm this payment.\n\n" +
        (error.message || "Please try again later."),
    );
    if (button) {
      button.disabled = false;
      button.textContent = status === "paid" ? "Accept payment" : "Reject";
    }
  }
}
function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
if (paymentsContainer) {
  loadPayments();
}
