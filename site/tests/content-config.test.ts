import { describe, it, expect } from 'vitest';
import { collections } from '../src/content.config';
import { photoSchema } from '../src/content/schema';

describe('collections', () => {
  it('defines a photos collection backed by photoSchema', () => {
    expect(collections.photos.schema).toBe(photoSchema);
  });
});
