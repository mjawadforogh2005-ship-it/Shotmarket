import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm";
const supabase = createClient(
  "https://xplcaiygifwnxyevvqsr.supabase.co",
  "sb_publishable_16S4x_HPLxfsUk1RTgR4Qw_gnvlyqD_",
);
document.addEventListener("DOMContentLoaded", () => {
  console.log("ShotMarket Supabase Upload System Loaded 🚀");
  const albumForm = document.getElementById("albumForm");
  const albumNameInput = document.getElementById("albumName");
  const eventDateInput = document.getElementById("eventDate");
  const locationInput = document.getElementById("location");
  const descriptionInput = document.getElementById("description");
  const fileInput = document.getElementById("photoInput");
  const dropzone = document.getElementById("dropzone");
  const photoGrid = document.getElementById("photoGrid");
  const photoCountLabel = document.getElementById("photoCount");
  const qrContainer = document.getElementById("qrcode");
  const qrPlaceholder = document.getElementById("qrPlaceholder");
  const qrStatus = document.getElementById("qrStatus");
  const downloadQrButton = document.getElementById("downloadQr");
  const successMessage = document.getElementById("successMessage");
  const createButton = document.querySelector(".create-album-btn");
  let selectedPhotos = [];
  getCurrentUser().then(user => {
    if (!user) return;
    const draft = JSON.parse(localStorage.getItem("shotmarket.upload." + user.id) || "null");
    if (!draft) return;
    const {name,event_date,location,description,privacy} = draft.metadata;
    albumNameInput.value = name;
    eventDateInput.value = event_date;
    locationInput.value = location;
    descriptionInput.value = description;
    for (const option of albumForm.querySelectorAll('[name="privacy"]')) option.checked = option.value === privacy;
    successMessage.style.display = "block";
    successMessage.textContent = "Interrupted upload found. Select the original files again to resume. Completed photos will be skipped.";
  }).catch(error => console.warn("Could not load upload progress:", error.message));
  async function getCurrentUser() {
    const { data, error } = await supabase.auth.getUser();
    if (error) {
      console.error("Could not get current user:", error);
      return null;
    }
    return data.user || null;
  }
  async function handleFiles(files) {
    if (createButton.disabled) return;
    const imageFiles = Array.from(files).filter((file) =>
      file.type.startsWith("image/"),
    );
    if (!imageFiles.length) {
      alert("Please select JPG, PNG or WEBP images.");
      return;
    }
    for (const file of imageFiles) {
      try {
        const preview = URL.createObjectURL(file);
        selectedPhotos.push({
          id: crypto.randomUUID(),
          file: file,
          name: file.name,
          preview: preview,
        });
      } catch (error) {
        console.error("Could not process image:", error);
      }
    }
    updatePhotoCount();
    displaySelectedPhotos();
  }
  if (fileInput) {
    fileInput.addEventListener("change", async function () {
      await handleFiles(this.files);
      this.value = "";
    });
  }
  if (dropzone) {
    dropzone.addEventListener("dragover", (event) => {
      event.preventDefault();
      dropzone.classList.add("dragover");
    });
    dropzone.addEventListener("dragleave", () => {
      dropzone.classList.remove("dragover");
    });
    dropzone.addEventListener("drop", async (event) => {
      event.preventDefault();
      dropzone.classList.remove("dragover");
      const files = event.dataTransfer.files;
      if (files?.length) {
        await handleFiles(files);
      }
    });
    dropzone.addEventListener("click", (event) => {
      if (event.target.closest(".browse-btn")) {
        return;
      }
      if (fileInput) {
        fileInput.click();
      }
    });
  }
  function updatePhotoCount() {
    if (!photoCountLabel) {
      return;
    }
    const count = selectedPhotos.length;
    photoCountLabel.textContent = `${count} photo${count === 1 ? "" : "s"}`;
  }
  function displaySelectedPhotos() {
    if (!photoGrid) {
      return;
    }
    photoGrid.innerHTML = "";
    selectedPhotos.forEach((photo) => {
      const wrapper = document.createElement("div");
      wrapper.className = "photo-preview";
      wrapper.innerHTML = `
                        <img
                            src="${photo.preview}"
                            alt="${escapeHTML(photo.name)}"
                        >
                    `;
      photoGrid.appendChild(wrapper);
    });
  }
  if (albumForm) {
    albumForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (createButton?.disabled) {
        return;
      }
      const user = await getCurrentUser();
      if (createButton.disabled) return;
      if (!user || user.is_anonymous) {
        alert("Please log in before creating an album.");
        window.location.href = "login.html";
        return;
      }
      const albumName = albumNameInput.value.trim();
      const eventDate = eventDateInput.value;
      const location = locationInput.value.trim();
      const description = descriptionInput.value.trim();
      const privacyElement = document.querySelector(
        'input[name="privacy"]:checked',
      );
      const privacy = privacyElement ? privacyElement.value : "private";
      if (!albumName) {
        alert("Please enter an album name.");
        return;
      }
      if (!eventDate) {
        alert("Please select the event date.");
        return;
      }
      if (!location) {
        alert("Please enter the event location.");
        return;
      }
      if (selectedPhotos.length === 0) {
        alert("Please upload at least one photo.");
        return;
      }
      if (createButton) {
        createButton.disabled = true;
        createButton.innerHTML = `
                            Creating Album...
                            <span>⏳</span>
                            `;
      }
      try {
        const key = "shotmarket.upload." + user.id;
        const metadata = {name:albumName,event_date:eventDate,location,description,privacy};
        let draft = JSON.parse(localStorage.getItem(key) || "null");
        if (!draft || JSON.stringify(draft.metadata) !== JSON.stringify(metadata)) {
          if (draft && !confirm("Start a different album? To resume the interrupted album, use its previous details.")) return;
          draft = {id:crypto.randomUUID(),token:crypto.randomUUID(),metadata,files:{}};
        }
        const signature = file => JSON.stringify([file.name,file.size,file.lastModified]);
        for (const photo of selectedPhotos) {
          const ref = signature(photo.file);
          draft.files[ref] ||= {id:crypto.randomUUID(),done:false};
        }
        const persist = () => localStorage.setItem(key, JSON.stringify(draft));
        persist();
        const album = {id:draft.id, gallery_token:draft.token};
        const galleryToken = album.gallery_token;
        const {error:albumError} = await supabase.from("albums").upsert({
          ...album, user_id:user.id, ...metadata
        }, {onConflict:"id",ignoreDuplicates:true});
        if (albumError) throw albumError;
        for (const photo of selectedPhotos) {
          const entry = draft.files[signature(photo.file)];
          if (entry.done) continue;
          const safeName = photo.file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
          const path = `${user.id}/${album.id}/${entry.id}-${safeName}`;
          const row = {id:entry.id,user_id:user.id,album_id:album.id,file_name:photo.file.name,
            storage_path:path,file_url:path,price:0,is_available:true};
          const {error:uploadError} = await supabase.storage.from("shotmarket-private")
            .upload(path,photo.file,{upsert:false,contentType:photo.file.type});
          if (uploadError && Number(uploadError.statusCode) !== 409 && uploadError.error !== "Duplicate") throw uploadError;
          await savePhotoPreview(supabase,row,photo.file);
          const {error} = await supabase.from("photos").upsert(row,{onConflict:"id",ignoreDuplicates:true});
          if (error) throw error;
          entry.done = true;
          persist();
        }
        if (Object.values(draft.files).some(entry => !entry.done)) {
          throw new Error("Progress saved. Select the remaining original files and submit again to finish this album.");
        }
        localStorage.removeItem(key);
        const galleryURL = getGalleryURL(
          album.id,
          album.gallery_token || galleryToken,
        );
        generateQRCode(album.id, album.gallery_token || galleryToken);
        const { error: qrError } = await supabase
          .from("albums")
          .update({
            qr_code: galleryURL,
          })
          .eq("id", album.id);
        if (qrError) {
          console.warn("QR URL could not be saved:", qrError);
        }
        if (successMessage) {
          successMessage.innerHTML = `
                                <strong>
                                    ✓ Album created successfully!
                                </strong>
                                <br>
                                ${selectedPhotos.length}
                                photo${selectedPhotos.length === 1 ? "" : "s"}
                                uploaded successfully.
                                <br>
                                Your customers can scan
                                the QR code to access this gallery.
                                `;
          successMessage.style.display = "block";
        }
        sessionStorage.setItem("shotmarket_current_album", album.id);
        console.log("ShotMarket album completed:", album.id);
        console.log("Gallery URL:", galleryURL);
        alert("Album created and photos uploaded successfully!");
        for (const photo of selectedPhotos) URL.revokeObjectURL(photo.preview);
        selectedPhotos = [];
        updatePhotoCount();
        displaySelectedPhotos();
      } catch (error) {
        console.error("ShotMarket upload error:", error);
        alert(
          error.message || "Something went wrong while creating the album.",
        );
      } finally {
        if (createButton) {
          createButton.disabled = false;
          createButton.innerHTML = `
                                Create Album & Generate QR
                                <span> →</span>
                                `;
        }
      }
    });
  }
  function generateQRCode(albumId, galleryToken) {
    if (!qrContainer) {
      console.warn("QR container not found.");
      return;
    }
    qrContainer.innerHTML = "";
    const galleryURL = getGalleryURL(albumId, galleryToken);
    if (typeof QRCode === "undefined") {
      qrContainer.innerHTML = `
                    <p style="color:#e8c547;">
                        QR library not loaded.
                    </p>
                    `;
      return;
    }
    new QRCode(qrContainer, {
      text: galleryURL,
      width: 180,
      height: 180,
      colorDark: "#000000",
      colorLight: "#ffffff",
      correctLevel: QRCode.CorrectLevel.H,
    });
    if (qrPlaceholder) {
      qrPlaceholder.style.display = "none";
    }
    qrContainer.style.display = "block";
    if (qrStatus) {
      qrStatus.textContent = "● QR Generated";
    }
    if (downloadQrButton) {
      downloadQrButton.style.display = "inline-flex";
      downloadQrButton.onclick = downloadQRCode;
    }
    console.log("QR Code URL:", galleryURL);
  }
  function getGalleryURL(albumId, galleryToken) {
    const basePath =
      window.location.origin + window.location.pathname.replace(/[^/]+$/, "");
    return (
      basePath +
      "gallery.html?album=" +
      encodeURIComponent(albumId) +
      "&token=" +
      encodeURIComponent(galleryToken)
    );
  }
  function downloadQRCode() {
    const qrImage = qrContainer?.querySelector("img");
    if (!qrImage) {
      alert("Please generate the QR code first.");
      return;
    }
    const link = document.createElement("a");
    link.href = qrImage.src;
    link.download = "shotmarket-qr-code.png";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
  function escapeHTML(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }
});
