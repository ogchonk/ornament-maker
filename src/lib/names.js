// What the page calls the visitor's art and what it makes, in words and in file names.

/** A file name as a title: "snow_flake.svg" reads "Snow Flake". */
export const title = (fileName) => fileName.replace(/\.svg$/i, '').split(/[_\-\s]+/).filter(Boolean)
  .map((part) => part[0].toUpperCase() + part.slice(1)).join(' ');

/** What the download box says is being downloaded, e.g. "Snow Flake star ornament, matte". */
export const downloadLine = (name, shape, finish) => [name, `${shape} ornament, ${finish}`].filter(Boolean).join(' ');

/** The downloaded file's name, without anything a file system dislikes. */
export const fileName = (artName, shape, ext) => `${artName.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '') || 'art'}-${shape}-ornament.${ext}`;
