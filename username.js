// Account keys stay lowercase, and extra spaces never create a second account.
export function parseUsername(value) {
  const username = typeof value === 'string' ? value.trim().replace(/ +/g, ' ').toLowerCase() : ''
  if (username.length < 3 || username.length > 30) {
    return { error: 'Enter a username with 3–30 characters.' }
  }
  if (!/^[a-z0-9_. -]+$/.test(username)) {
    return {
      error: 'Use letters A–Z, numbers, spaces, dots, dashes or underscores in your username.',
    }
  }
  return { username }
}
