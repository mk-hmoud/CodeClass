import { getLanguages } from '../models/LanguageModel';
import { handler } from '../utils/handler';

export const getLanguagesController = handler('Failed to fetch languages', async (_req, res) => {
  res.json({ success: true, data: await getLanguages() });
});
