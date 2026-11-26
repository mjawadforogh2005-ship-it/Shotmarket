const field = (id) => document.getElementById(id);
const detailFields = ["professionalTitle", "phone", "location", "bio", "website", "instagram", "facebook"];
let user;
let saved;
let avatar;

function renderProfile() {
  field("fullName").value = saved.full_name;
  field("email").value = user.email;
  for (const name of detailFields) field(name).value = saved.profile_details?.[name] || "";
  avatar = saved.avatar_url || "";
  field("profileDisplayName").textContent = saved.full_name;
  document.querySelector(".profile-role").textContent = field("professionalTitle").value || "Photographer";
  field("profileDisplayLocation").textContent = field("location").value || "Location not set";
  renderAvatar();
}

function renderAvatar() {
  const container = field("profileAvatar");
  if (avatar) {
    const img = new Image();
    img.alt = "Profile photo";
    img.src = avatar;
    container.replaceChildren(img);
  } else {
    container.textContent = saved.full_name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  }
}

async function persist(changes) {
  const current = await getCurrentUser();
  if (!current || current.id !== user.id) throw new Error("Your session changed. Reload the page.");
  const { error } = await supabaseClient.from("profiles")
    .upsert({ id: user.id, ...(!saved.id && { full_name: saved.full_name }), ...changes }).select("id").single();
  if (error) throw error;
  Object.assign(saved, changes, { id: user.id });
}

function handleSave(formId, action) {
  field(formId).addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (form.inert) return;
    form.inert = true;
    try {
      await action();
      showToast("Changes saved.");
    } catch (error) {
      showToast(error.message || "Could not save changes. Try again.");
    } finally {
      form.inert = false;
    }
  });
}

handleSave("profileForm", async () => {
  const fullName = field("fullName").value.trim();
  if (!fullName) throw new Error("Enter your full name.");
  const details = Object.fromEntries(detailFields.map(name => [name, field(name).value.trim()]));
  await persist({ full_name: fullName, profile_details: details, avatar_url: avatar || null });
  renderProfile();
});

handleSave("bankForm", async () => {
  const bank_name = field("bankName").value.trim();
  const bank_account_name = field("accountName").value.trim();
  const bank_account_number = field("accountNumber").value.trim();
  if (!bank_name || !bank_account_name || !bank_account_number) throw new Error("Complete all three bank fields.");
  await persist({ bank_name, bank_account_name, bank_account_number, bank_currency: field("paymentCurrency").value });
});

field("cancelProfile").addEventListener("click", renderProfile);
field("avatarInput").addEventListener("change", () => {
  const file = field("avatarInput").files[0];
  if (!file || !saved) return;
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 512000) {
    showToast("Choose a JPG, PNG or WebP smaller than 500 KB.");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    avatar = reader.result;
    renderAvatar();
    showToast("Choose Save Changes to save your photo.");
  };
  reader.readAsDataURL(file);
});

document
  .getElementById("changePasswordBtn")
  .addEventListener("click", function () {
    showToast("Password management will be connected to the backend later.");
  });

document
  .getElementById("notificationToggle")
  .addEventListener("change", function () {
    localStorage.setItem(`shotmarket_notifications_${user?.id}`, this.checked);
    showToast(
      this.checked ? "Notifications enabled." : "Notifications disabled.",
    );
  });

function loadNotificationState() {
  const saved = localStorage.getItem(`shotmarket_notifications_${user?.id}`);
  if (saved !== null) {
    document.getElementById("notificationToggle").checked = saved === "true";
  }
}

function showToast(message) {
  const toast = document.getElementById("profileToast");
  const messageElement = document.getElementById("toastMessage");
  messageElement.textContent = message;
  toast.classList.add("show");

  setTimeout(function () {
    toast.classList.remove("show");
  }, 3000);
}

function loadStatistics() {
  try {
    const albums = JSON.parse(localStorage.getItem("shotmarket_albums")) || [];

    document.getElementById("albumCount").textContent = albums.length;

    let totalPhotos = 0;

    albums.forEach(function (album) {
      if (album.photos && Array.isArray(album.photos)) {
        totalPhotos += album.photos.length;
      }
    });

    document.getElementById("photoCount").textContent = totalPhotos;
  } catch (error) {
    console.error("Could not load statistics:", error);
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  try {
    user = await getCurrentUser();
    if (!user || user.is_anonymous) {
      window.location.replace("login.html");
      return;
    }
    const { data, error } = await supabaseClient.from("profiles")
      .select("id, full_name, profile_details, avatar_url, bank_name, bank_account_name, bank_account_number, bank_currency")
      .eq("id", user.id).maybeSingle();
    if (error) throw error;
    saved = { ...data, full_name: data?.full_name || user.user_metadata?.full_name || user.email.split("@")[0] };
    renderProfile();
    field("bankName").value = data?.bank_name || "";
    field("accountName").value = data?.bank_account_name || "";
    field("accountNumber").value = data?.bank_account_number || "";
    field("paymentCurrency").value = data?.bank_currency || "KZT";
    field("profileForm").inert = false;
    field("bankForm").inert = false;
    loadNotificationState();
    loadStatistics();
  } catch (error) {
    showToast("Could not load your profile. Reload and try again.");
  }
});
