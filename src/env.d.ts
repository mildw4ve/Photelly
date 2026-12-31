import type { PhotoApi } from '../shared/types';

declare global {
  interface Window {
    photelly: PhotoApi;
  }
}

export {};
