const dashboardSupabase = supabaseClient;

document.addEventListener("DOMContentLoaded", async function () {
  console.log("ShotMarket Dashboard Loaded 🚀");
  const { data: sessionData, error: sessionError } =
    await dashboardSupabase.auth.getSession();

  if (sessionError) {
    console.error("Session error:", sessionError);
    window.location.href = "login.html";
    return;
  }

  const session = sessionData?.session;

  if (!session || session.user.is_anonymous) {
    window.location.href = "login.html";
    return;
  }

  const user = session.user;

  console.log("Logged in photographer:", user);
  await loadProfile(user);
  await loadDashboardData(user.id);
  const logoutButton = document.getElementById("logoutButton");

  if (logoutButton) {
    logoutButton.addEventListener("click", async function () {
      const { error } = await dashboardSupabase.auth.signOut();

      if (error) {
        console.error("Logout error:", error);
        alert("Could not log out.");
        return;
      }

      window.location.href = "login.html";
    });
  }
  const createAlbumButton = document.getElementById("createAlbumButton");

  if (createAlbumButton) {
    createAlbumButton.addEventListener("click", function () {
      window.location.href = "upload.html";
    });
  }
});
async function loadProfile(user) {
  try {
    const { data, error } = await dashboardSupabase
      .from("profiles")
      .select("full_name, avatar_url")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      console.error("Profile loading error:", error);
      return;
    }

    const fullName = data?.full_name || user.user_metadata?.full_name || user.email?.split("@")[0] || "Photographer";

    const welcomeName = document.getElementById("welcomeName");

    if (welcomeName) {
      welcomeName.textContent = fullName;
    }
    const navUserName = document.getElementById("userDisplayName");

    if (navUserName) {
      navUserName.textContent = fullName;
    }

    const avatar = document.getElementById("userAvatar");

    if (avatar) {
      avatar.textContent = getInitials(fullName);
    }
  } catch (error) {
    console.error("Profile error:", error);
  }
}
async function loadDashboardData(userId) {
  try {
    const { data: albums, error: albumsError } = await dashboardSupabase
      .from("albums")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", {
        ascending: false,
      });

    if (albumsError) {
      throw albumsError;
    }

    const albumList = albums || [];
    const { data: photos, error: photosError } = await dashboardSupabase
      .from("photos")
      .select("*")
      .eq("user_id", userId);

    if (photosError) {
      throw photosError;
    }

    const photoList = photos || [];
    const { data: payments, error: paymentsError } = await dashboardSupabase
      .from("payments")
      .select("status, amount")
      .eq("user_id", userId);

    if (paymentsError) {
      console.warn("Payments could not be loaded:", paymentsError);
    }

    const paymentList = payments || [];
    const totalAlbums = albumList.length;

    const totalPhotos = photoList.length;

    const deliveredPhotos = photoList.filter(
      (photo) => photo.is_available === false,
    ).length;

    const paidPayments = paymentList.filter(
      (payment) => payment.status === "paid",
    );

    const totalRevenue = paidPayments.reduce(function (total, payment) {
      return total + Number(payment.amount || 0);
    }, 0);
    setText("totalAlbums", totalAlbums);

    setText("totalPhotos", totalPhotos);

    setText("photosDelivered", deliveredPhotos);

    setText("totalRevenue", formatCurrency(totalRevenue));
    renderRecentAlbums(albumList, photoList);

    setupDashboardQRCode(albumList[0]);
    const emptyState = document.getElementById("emptyAlbums");

    if (emptyState) {
      emptyState.style.display = albumList.length === 0 ? "block" : "none";
    }
  } catch (error) {
    console.error("Dashboard data error:", error);

    alert("Could not load dashboard data.");
  }
}
function renderRecentAlbums(albums, photos) {
  const container = document.getElementById("recentAlbums");

  if (!container) {
    console.warn("recentAlbums element not found.");
    return;
  }

  container.innerHTML = "";

  if (albums.length === 0) {
    container.innerHTML = `
            <div class="dashboard-empty">
                <i class="fa-regular fa-images"></i>
                <h3>No albums yet</h3>
                <p>
                    Create your first album
                    to start delivering photos.
                </p>
                <a
                    href="upload.html"
                    class="empty-action"
                >
                    Create Album
                </a>
            </div>
        `;
    return;
  }

  const recentAlbums = albums;

  recentAlbums.forEach(function (album) {
    const albumPhotos = photos.filter((photo) => photo.album_id === album.id);

    const card = document.createElement("div");

    card.className = "dashboard-album";

    card.innerHTML = `
                <div class="album-thumbnail">
                    ${
                      albumPhotos.length > 0
                        ? `
                                <div class="album-photo-count">
                                    <i class="fa-solid fa-images"></i>
                                    ${albumPhotos.length}
                                </div>
                              `
                        : `
                                <i class="fa-regular fa-image"></i>
                              `
                    }
                </div>

                <div class="album-main">
                    <h3>
                        ${escapeHTML(album.name || "Untitled Album")}
                    </h3>
                    <p>
                        ${
                          album.event_date
                            ? formatDate(album.event_date)
                            : "No date"
                        }
                        •
                        ${albumPhotos.length}
                        photo${albumPhotos.length === 1 ? "" : "s"}
                    </p>
                </div>

                <div class="album-status">
                    <span
                        class="status-badge ${
                          album.privacy === "private" ? "private" : "public"
                        }"
                    >
                        ${album.privacy === "private" ? "Private" : "Public"}
                    </span>
                </div>

                <button
                    class="album-open"
                    data-album-id="${album.id}"
                    type="button"
                >
                    Open
                    <i class="fa-solid fa-arrow-right"></i>
                </button>
            `;

    const remove = document.createElement("button");
    if (albumPhotos.length) {
      const previews = document.createElement("button");
      previews.type = "button";
      previews.className = "secondary-button";
      previews.textContent = "Prepare gallery previews";
      previews.onclick = async () => {
        previews.disabled = true;
        let ready = 0;
        try {
          for (const photo of albumPhotos) {
            for (const bucket of ["shotmarket-private", "shotmarket-photos"]) {
              const {data} = await dashboardSupabase.storage.from(bucket).download(photo.storage_path);
              if (!data) continue;
              await savePhotoPreview(dashboardSupabase, photo, data);
              ready++;
              break;
            }
          }
          alert(`${ready} of ${albumPhotos.length} previews prepared. Restore any missing originals to finish.`);
        } catch (error) {
          alert(error.message);
        } finally { previews.disabled = false; }
      };
      card.append(previews);
      const restore = document.createElement("details");
      const title = document.createElement("summary");
      title.textContent = "Restore missing original";
      restore.append(title);
      const picker = document.createElement("input");
      picker.type = "file";
      picker.multiple = true;
      picker.accept = "image/*";
      picker.setAttribute("aria-label", "Choose photos to restore");
      const assignments = document.createElement("div");
      restore.append(picker, assignments);
      picker.onchange = () => {
        assignments.replaceChildren();
        const files = Array.from(picker.files);
        if (!files.length) return;
        if (files.length > albumPhotos.length || files.some(file => !file.type.startsWith("image/"))) {
          alert(window.shotmarketText("Choose up to one image per existing photo in this album."));
          picker.value = "";
          return;
        }
        const matched = files.map(file => albumPhotos.find(photo => photo.file_name === file.name));
        const remaining = albumPhotos.filter(photo => !matched.includes(photo));
        const rows = files.map((file, index) => {
          const label = document.createElement("label");
          label.style.display = "block";
          label.append(file.name + " → ");
          const select = document.createElement("select");
          for (const photo of albumPhotos) select.add(new Option(photo.file_name, photo.id));
          select.value = (matched[index] || remaining.shift()).id;
          label.append(select);
          assignments.append(label);
          return {file, select, label};
        });
        const save = document.createElement("button");
        save.type = "button";
        save.className = "secondary-button";
        save.textContent = "Restore selected photos";
        assignments.append(save);
        save.onclick = async () => {
          const pending = rows.filter(row => row.label.isConnected);
          if (new Set(pending.map(row => row.select.value)).size !== pending.length) {
            alert(window.shotmarketText("Choose a different destination for each image."));
            return;
          }
          save.disabled = picker.disabled = true;
          pending.forEach(row => row.select.disabled = true);
          try {
            for (const row of pending) {
              const photo = albumPhotos.find(item => item.id === row.select.value);
              const {error} = await dashboardSupabase.storage.from("shotmarket-private")
                .upload(photo.storage_path, row.file, {upsert:false, contentType:row.file.type});
              if (error) throw new Error(row.file.name + ": " + error.message);
              await savePhotoPreview(dashboardSupabase, photo, row.file);
              row.label.remove();
            }
            picker.value = "";
            assignments.replaceChildren();
            alert(window.shotmarketText("Selected photos restored."));
          } catch (error) {
            alert(error.message);
          } finally {
            pending.forEach(row => row.select.disabled = false);
            save.disabled = picker.disabled = false;
          }
        };
      };
      card.append(restore);
    }
    remove.className = "secondary-button";
    remove.type = "button";
    remove.textContent = "Delete album";
    remove.addEventListener("click", async () => {
      if (!confirm(`Permanently delete "${album.name}", its photo listings, payments and receipts? This cannot be undone.`)) return;
      remove.disabled = true;
      const { error } = await dashboardSupabase.from("albums").delete()
        .eq("id", album.id).eq("user_id", album.user_id).select("id").single();
      if (error) {
        alert("Could not delete this album. Refresh and try again.");
        remove.disabled = false;
      } else {
        location.reload();
      }
    });
    card.appendChild(remove);
    container.appendChild(card);
  });
  const openButtons = container.querySelectorAll(".album-open");

  openButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      const albumId = button.dataset.albumId;

      const album = albums.find((item) => item.id === albumId);
      const link = generateGalleryURL(albumId, album?.gallery_token);
      if (link) window.location.assign(link);
      else alert("This album has no gallery token. Please contact the photographer.");
    });
  });
}

function setText(id, value) {
  const element = document.getElementById(id);

  if (element) {
    element.textContent = value;
  }
}

function formatCurrency(amount) {
  return Number(amount).toLocaleString("en-US") + " KZT";
}

function formatDate(date) {
  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) {
    return date;
  }

  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function getInitials(name) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function escapeHTML(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
function setupDashboardQRCode(latestAlbum) {
  const downloadButton = document.getElementById("downloadQR");
  const copyButton = document.getElementById("copyGalleryBtn");
  if (!latestAlbum?.id) {
    if (downloadButton) {
      downloadButton.disabled = true;
    }
    if (copyButton) {
      copyButton.disabled = true;
    }
    return;
  }

  if (typeof generateAlbumQRCode === "function") {
    generateAlbumQRCode(latestAlbum.id, "qr-code", latestAlbum.gallery_token);
  }
  if (downloadButton) {
    downloadButton.addEventListener("click", function () {
      downloadQRCode(`shotmarket-${latestAlbum.id}-qr.png`);
    });
  }
  if (copyButton) {
    copyButton.addEventListener("click", function () {
      copyGalleryURL(latestAlbum.id, latestAlbum.gallery_token);
    });
  }
}
