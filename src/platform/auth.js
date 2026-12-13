// Lecturer mode. The app runs entirely in the browser, so this only keeps the editing
// tools out of students' way; anyone reading the source can get in.
// Only the SHA-256 hash of the password is stored. Default password: "lecturer".
// To change it, put the hash of the new password here, e.g. in the browser console:
//   crypto.subtle.digest('SHA-256', new TextEncoder().encode('new password'))
//     .then(b => console.log([...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')))
const PASSWORD_SHA256 = '1ca7aaa322fbe8cd8619d8815b681f67b675dc7fbe826660444301fc591a9579';
const SESSION_KEY = 'op2.lecturer';

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function login(password) {
  const ok = (await sha256(password)) === PASSWORD_SHA256;
  if (ok) sessionStorage.setItem(SESSION_KEY, '1');
  return ok;
}

export function logout() {
  sessionStorage.removeItem(SESSION_KEY);
}

export const isLecturer = () => sessionStorage.getItem(SESSION_KEY) === '1';
