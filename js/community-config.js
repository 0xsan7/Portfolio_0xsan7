// Local Wrangler previews use the local database; the published site uses D1.
export const apiBase = typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname)
  ? '' : 'https://0xsan7-portfolio.santiagojerald734.workers.dev';
export const email = 'santiagojerald734@gmail.com';
// Enable only after configuring RESEND_API_KEY and a verified CONTACT_FROM.
export const directContact = false;

export const playlistUrl = 'https://open.spotify.com/playlist/37i9dQZEVXd05wJk6ppCO9';

// Selected from Santiago's supplied song list. Spotify handles licensed playback.
export const tracks = [
  { title: 'luther', artist: 'Kendrick Lamar, SZA', id: '45J4avUb9Ni0bnETYaYFVJ' },
  { title: 'All The Stars', artist: 'Kendrick Lamar, SZA', id: '3GCdLUSnKSMJhs4Tj6CV3s' },
  { title: 'Stereo Hearts', artist: 'Gym Class Heroes, Adam Levine', id: '0qOnSQQF0yzuPWsXrQ9paz' },
  { title: 'NIGHTS LIKE THIS', artist: 'The Kid LAROI', id: '3X8UdVWjXhgAxgiBkkcdtD' },
  { title: 'No Role Modelz', artist: 'J. Cole', id: '68Dni7IE4VyPkTOH9mRWHr' },
  { title: 'Am I Dreaming', artist: 'Metro Boomin, A$AP Rocky, Roisee', id: '6Ec5LeRzkisa5KJtwLfOoW' },
  { title: "BABY I'M BACK", artist: 'The Kid LAROI', id: '5kDgJffgJ0lYHTSiaXFWNw' },
];
