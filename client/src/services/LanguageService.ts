import apiClient from "./APIclient";
import { Language } from "../types/Language";

export const getLanguages = async (): Promise<Language[]> => {
  const response = await apiClient.get("/language/languages");
  return response.data.data as Language[];
};
