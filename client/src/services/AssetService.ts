import apiClient from "./APIclient";

const readAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Upload an image and get back its relative URL (e.g. "/api/assets/<id>") to
 *  drop into a Markdown description. */
export const uploadImage = async (file: File): Promise<string> => {
  const dataUrl = await readAsDataUrl(file);
  const { data } = await apiClient.post("/assets", { dataUrl });
  return data.data.url as string;
};
