import { getRedis, loadState, saveState, buildProfilePrompt, callGemini, fetchTmdbPoster } from './_lib/curator.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const message = String(body.message || '').trim();
    const redis = getRedis();
    const state = await loadState(redis);
    const history = (Array.isArray(body.history) && body.history.length ? body.history : (state.chatHistory || [])).slice(-10);
    const media = body.media && body.media.dataBase64 ? body.media : null;

    if (!message && !media) {
      return res.status(400).json({ ok: false, error: 'Please enter a message or upload a Reel/screenshot.' });
    }

    const systemInstructions = [
      buildProfilePrompt(state),
      '',
      'CHAT RESPONSE FORMAT:',
      'For every recommended or identified movie/series, present structured CineMate details in clean markdown:',
      '- **Title (Year)** — Movie or Web Series',
      '- **Plot Summary:** 2-sentence spoiler-free hook',
      '- **Genres & Mood:** matching tags',
      '- **Language & Audio:** e.g. English, Hindi, or South Indian (Hindi Dubbed)',
      '- **Where to Watch (India):** OTT platform + Included/Rent',
      '- **Runtime / Seasons:** exact runtime or season count',
      '- **CineMate Verdict:** why it fits your profile & Watch Setting',
      'If the user uploads a Reel video or screenshot, identify all movies/series shown, verify where they stream in India, and filter them against the user profile.',
      'Whenever you recommend or extract specific titles that the user might want to add to their Watchlist, ALSO include a fenced ```json block at the VERY END of your response with an array of objects using these exact keys:',
      '[{"type":"movie"|"series","title":"","year":"","summary":"2-sentence spoiler-free plot","genres":[""],"setting":"Solo / Weekend","language":"","ott":"","ottTag":"Included"|"Rent","runtime":"","finalBossReason":"","badge":"Chat Pick"|"Reel Extract"|"Upcoming","url":"","releaseDate":"YYYY-MM-DD or empty"}]',
      'If no specific title is being recommended/extracted, omit the JSON block.'
    ].join('\n');

    const convoText = history.map(h => `${h.role === 'user' ? 'User' : 'CineMate'}: ${h.text}`).join('\n');
    const promptText = [
      systemInstructions,
      convoText ? `\nRecent conversation:\n${convoText}` : '',
      `\nUser: ${message || 'Identify the movies or series in this uploaded Reel/image and check where they stream in India for my profile.'}`
    ].filter(Boolean).join('\n');

    const parts = [{ text: promptText }];
    if (media) {
      parts.push({
        inline_data: {
          mime_type: media.mimeType || 'video/mp4',
          data: media.dataBase64
        }
      });
    }

    const rawText = await callGemini({ parts, temperature: 0.6 });
    let reply = rawText;
    let recommendations = [];

    const jsonBlockMatch = rawText.match(/```json\s*([\s\S]*?)```/i);
    if (jsonBlockMatch) {
      reply = rawText.replace(jsonBlockMatch[0], '').trim();
      try {
        const parsed = JSON.parse(jsonBlockMatch[1].trim());
        if (Array.isArray(parsed)) {
          recommendations = await Promise.all(parsed.map(async (p) => {
            const poster = await fetchTmdbPoster(p.title, p.year, p.type);
            return {
              id: 'chat_' + Math.random().toString(36).slice(2, 10),
              type: p.type || 'movie',
              title: p.title || '',
              year: String(p.year || ''),
              summary: p.summary || '',
              genres: Array.isArray(p.genres) ? p.genres : [],
              setting: p.setting || 'Solo Watch',
              language: p.language || 'English',
              ott: p.ott || 'Netflix',
              ottTag: p.ottTag || 'Included',
              runtime: p.runtime || '',
              finalBossReason: p.finalBossReason || '',
              badge: p.badge || 'Chat Pick',
              poster,
              url: p.url || '',
              releaseDate: p.releaseDate || '',
              createdAt: new Date().toISOString()
            };
          }));
        }
      } catch {
        recommendations = [];
      }
    }

    const userText = message + (media ? `\n[Attached: ${media.name || 'media'}]` : '');
    state.chatHistory = [
      ...(state.chatHistory || []),
      { role: 'user', text: userText, createdAt: new Date().toISOString() },
      { role: 'assistant', text: reply, recommendations, createdAt: new Date().toISOString() }
    ].slice(-60);
    await saveState(redis, state);

    return res.status(200).json({ ok: true, reply, recommendations });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err.message || err) });
  }
}
