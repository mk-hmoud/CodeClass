import { api } from './APIclient';
import { Language } from '../types/Language';

export const getLanguages = () => api.get<Language[]>('/language/languages');
