import { api } from './APIclient';

const readAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Uploads an image and gives its address, such as "/api/assets/<id>", for use
 *  in a Markdown description. */
export const uploadImage = async (file: File): Promise<string> =>
  (await api.post<{ url: string }>('/assets', { dataUrl: await readAsDataUrl(file) })).url;
