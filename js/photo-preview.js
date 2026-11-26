async function savePhotoPreview(client, photo, file) {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 640 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    ctx.textAlign = "center";
    ctx.font = `bold ${Math.max(11, Math.round(canvas.width / 14))}px sans-serif`;
    ctx.fillStyle = "rgba(255,255,255,.68)";
    ctx.shadowColor = "#333";
    ctx.shadowBlur = 3;
    ctx.fillText("ShotMarket", canvas.width / 2, canvas.height / 2);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", .72));
    if (!blob) throw new Error("Could not prepare preview.");
    const path = `${photo.user_id}/${photo.album_id}/${photo.id}.jpg`;
    const {error} = await client.storage.from("shotmarket-previews").upload(path, blob, {contentType:"image/jpeg", upsert:true});
    if (error) throw error;
  } finally {
    URL.revokeObjectURL(url);
  }
}
