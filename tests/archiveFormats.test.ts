import test from 'node:test';
import assert from 'node:assert/strict';
import {
  archiveFormatFromName,
  detectArchiveFormat,
  stripArchiveExtension,
} from '../electron/archiveFormats';

function header(bytes: number[], pad = 512): Buffer {
  const buffer = Buffer.alloc(Math.max(pad, bytes.length));
  buffer.set(bytes, 0);
  return buffer;
}

test('archive formats are detected from their magic bytes', () => {
  assert.equal(detectArchiveFormat(header([0x50, 0x4b, 0x03, 0x04])), 'zip');
  assert.equal(detectArchiveFormat(header([0x50, 0x4b, 0x05, 0x06])), 'zip');
  assert.equal(
    detectArchiveFormat(header([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])),
    '7z'
  );
  assert.equal(
    detectArchiveFormat(header([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01])),
    'rar'
  );
  assert.equal(detectArchiveFormat(header([0x1f, 0x8b, 0x08])), 'gzip');
  assert.equal(detectArchiveFormat(header([0x42, 0x5a, 0x68, 0x39])), 'bzip2');
  assert.equal(
    detectArchiveFormat(header([0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00])),
    'xz'
  );
  assert.equal(
    detectArchiveFormat(header([0x28, 0xb5, 0x2f, 0xfd])),
    'zstd'
  );
});

test('tar is detected from the ustar marker at offset 257', () => {
  const buffer = Buffer.alloc(512);
  buffer.write('ustar', 257, 'latin1');
  assert.equal(detectArchiveFormat(buffer), 'tar');
});

test('a renamed archive is read by its contents, not its name', () => {
  assert.equal(
    detectArchiveFormat(
      header([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]),
      'SomeMod.zip'
    ),
    '7z'
  );
});

test('names are the fallback when the header is uninformative', () => {
  const text = header([0x41, 0x42, 0x43]);
  assert.equal(detectArchiveFormat(text, 'Mod.zip'), 'zip');
  assert.equal(detectArchiveFormat(text, 'Mod.7z'), '7z');
  assert.equal(detectArchiveFormat(text, 'Mod.RAR'), 'rar');
  assert.equal(detectArchiveFormat(text, 'Mod.tar'), 'tar');
  assert.equal(detectArchiveFormat(text, 'Mod.tar.gz'), 'gzip');
  assert.equal(detectArchiveFormat(text, 'Mod.tgz'), 'gzip');
  assert.equal(detectArchiveFormat(text, 'Mod.tar.bz2'), 'bzip2');
  assert.equal(detectArchiveFormat(text, 'Mod.tar.xz'), 'xz');
  assert.equal(detectArchiveFormat(text, 'Mod.zst'), 'zstd');
  assert.equal(detectArchiveFormat(text, 'readme.txt'), 'unknown');
  assert.equal(detectArchiveFormat(Buffer.alloc(0)), 'unknown');
});

test('archive extensions are stripped for the folder name', () => {
  assert.equal(stripArchiveExtension('MyMod.zip'), 'MyMod');
  assert.equal(stripArchiveExtension('MyMod.7z'), 'MyMod');
  assert.equal(stripArchiveExtension('MyMod.rar'), 'MyMod');
  assert.equal(stripArchiveExtension('MyMod.tar'), 'MyMod');
  assert.equal(stripArchiveExtension('MyMod.tar.gz'), 'MyMod');
  assert.equal(stripArchiveExtension('MyMod.TGZ'), 'MyMod');
  assert.equal(stripArchiveExtension('MyMod.tar.bz2'), 'MyMod');
  assert.equal(stripArchiveExtension('MyMod.tar.xz'), 'MyMod');
  assert.equal(stripArchiveExtension('MyMod v1.2'), 'MyMod v1.2');
});
