export function avatarLabel(file: File) {
  return file.type.replace("image/", "").toUpperCase();
}
