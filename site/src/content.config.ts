import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { photoSchema } from './content/schema';

const photos = defineCollection({
  loader: glob({ pattern: '**/*.yaml', base: './src/content/photos' }),
  schema: photoSchema,
});

export const collections = { photos };
