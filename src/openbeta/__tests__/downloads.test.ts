import { describe, expect, it } from '@jest/globals';

import type { Download } from '../../db/downloads';
import { downloadStatus, formatBytes } from '../download-labels';
import { MAX_DOWNLOAD_CLIMBS, tooBigToDownload } from '../download-queue';
import { mediaRemoteUrl } from '../media';

const base: Download = {
  areaId: 'a1',
  name: 'Shagg Crag',
  pathTokens: ['USA', 'Maine', 'Shagg Crag'],
  state: 'done',
  error: null,
  climbs: 42,
  photosTotal: 3,
  photosDone: 3,
  bytes: 750_000,
  createdAt: 0,
};

describe('mediaRemoteUrl', () => {
  it('prefixes the media host and asks for a resized image', () => {
    expect(mediaRemoteUrl({ mediaUrl: '/u/abc/photo.jpeg' }, 600)).toBe('https://media.openbeta.io/u/abc/photo.jpeg?w=600');
  });

  it('tolerates a path without a leading slash', () => {
    expect(mediaRemoteUrl({ mediaUrl: 'u/abc/photo.jpeg' }, 1200)).toBe(
      'https://media.openbeta.io/u/abc/photo.jpeg?w=1200',
    );
  });
});

describe('tooBigToDownload', () => {
  it('allows unknown and small areas', () => {
    expect(tooBigToDownload(null)).toBe(false);
    expect(tooBigToDownload(MAX_DOWNLOAD_CLIMBS)).toBe(false);
  });

  it('refuses areas over the cap', () => {
    expect(tooBigToDownload(MAX_DOWNLOAD_CLIMBS + 1)).toBe(true);
    expect(tooBigToDownload(206_266)).toBe(true);
  });
});

describe('formatBytes', () => {
  it('picks a readable unit', () => {
    expect(formatBytes(0)).toBe('0 KB');
    expect(formatBytes(250_000)).toBe('250 KB');
    expect(formatBytes(4_200_000)).toBe('4.2 MB');
    expect(formatBytes(48_000_000)).toBe('48 MB');
    expect(formatBytes(1_500_000_000)).toBe('1.5 GB');
  });
});

describe('downloadStatus', () => {
  it('describes each state', () => {
    expect(downloadStatus(base)).toBe('42 climbs · 3 photos · 750 KB');
    expect(downloadStatus({ ...base, state: 'walking', climbs: 0 })).toBe('Waiting to start…');
    expect(downloadStatus({ ...base, state: 'walking', climbs: 12 })).toBe('Saving climbs… 12 so far');
    expect(downloadStatus({ ...base, state: 'photos', photosDone: 1 })).toBe('Saving photos… 1 of 3');
    expect(downloadStatus({ ...base, state: 'failed', error: 'Too big' })).toBe('Too big');
  });
});
