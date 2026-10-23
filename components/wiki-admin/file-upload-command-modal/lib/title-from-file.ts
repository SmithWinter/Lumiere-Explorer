export function titleFromFile(file: File | null) {
  if (!file) {
    return "";
  }
  return file.name.replace(/\.[^.]+$/, "").trim() || file.name;
}
