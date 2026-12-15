import { add } from './elements.js';
import { HouseFileError, MAX_TEXT, parseHouse, serializeHouse } from './storage.js';

const NAME = 'house.house.json';
// Some browsers read a download only after the click that starts it.
const DOWNLOAD_MS = 60_000;

// Downloads a house as a file.
export function saveCopy(house) {
  const url = URL.createObjectURL(new Blob([serializeHouse(house)], { type: 'application/json' }));
  const link = add(document.body, 'a', '', { href: url, download: NAME, hidden: true });
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_MS);
}

// Reads a house from a file, or throws a HouseFileError.
async function readHouse(file) {
  // A text is never longer than its file, so this is refused before any of it is read.
  if (file.size > MAX_TEXT) throw new HouseFileError();
  const text = await file.text().catch(() => null);
  return parseHouse(text);
}

// Returns a function that lets people choose a file. `onRead` gets a promise of its house.
export function createFilePicker(onRead) {
  const input = add(document.body, 'input', '', { type: 'file', accept: '.json,application/json', hidden: true });
  input.addEventListener('change', () => {
    const [file] = input.files;
    if (file) onRead(readHouse(file));
  });
  return () => {
    // Otherwise choosing the same file again would change nothing.
    input.value = '';
    input.click();
  };
}
