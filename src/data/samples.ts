import type { PhotoItem, StudioGradient } from '../types/studio';

export const SAMPLE_PHOTOS: PhotoItem[] = [
  {
    id: 'sample-portrait',
    name: 'Studio Portrait.jpg',
    width: 1200,
    height: 900,
    sourceUrl: '/src/assets/images/sample_portrait_studio_1797153043002.jpg',
    status: 'idle',
    isSample: true,
    category: 'Portrait',
  },
  {
    id: 'sample-headphones',
    name: 'Studio Headphones.jpg',
    width: 1200,
    height: 900,
    sourceUrl: '/src/assets/images/sample_product_headphones_1797153043867.jpg',
    status: 'idle',
    isSample: true,
    category: 'Product',
  },
  {
    id: 'sample-retriever',
    name: 'Golden Retriever.jpg',
    width: 1200,
    height: 900,
    sourceUrl: '/src/assets/images/sample_pet_retriever_1797153043037.jpg',
    status: 'idle',
    isSample: true,
    category: 'Pet & Fur',
  },
  {
    id: 'sample-camera',
    name: 'Rangefinder Camera.jpg',
    width: 1200,
    height: 900,
    sourceUrl: '/src/assets/images/sample_camera_vintage_1797153046303.jpg',
    status: 'idle',
    isSample: true,
    category: 'Hardware',
  },
];

export const SOLID_SWATCHES: Array<{ label: string; value: string }> = [
  { label: 'Pure White', value: '#FFFFFF' },
  { label: 'Studio Gray', value: '#E5E7EB' },
  { label: 'Warm Sand', value: '#F5EFE6' },
  { label: 'Obsidian', value: '#09090B' },
  { label: 'Cobalt', value: '#2563EB' },
  { label: 'Sage Mist', value: '#D1FAE5' },
  { label: 'Terracotta', value: '#E07A5F' },
  { label: 'Deep Slate', value: '#1E293B' },
];

export const STUDIO_GRADIENTS: StudioGradient[] = [
  {
    id: 'cobalt-studio',
    label: 'Cobalt Studio',
    stops: ['#1E3A8A', '#0F172A'],
    angle: 135,
  },
  {
    id: 'warm-paper',
    label: 'Warm Editorial',
    stops: ['#F5F0E8', '#E2D6C5'],
    angle: 160,
  },
  {
    id: 'silver-cyclorama',
    label: 'Silver Cyclorama',
    stops: ['#F8FAFC', '#CBD5E1'],
    angle: 180,
  },
  {
    id: 'sunset-amber',
    label: 'Amber Glow',
    stops: ['#F59E0B', '#9A3412'],
    angle: 135,
  },
  {
    id: 'charcoal-depth',
    label: 'Charcoal Depth',
    stops: ['#27272A', '#09090B'],
    angle: 145,
  },
  {
    id: 'emerald-editorial',
    label: 'Botanical Dusk',
    stops: ['#065F46', '#022C22'],
    angle: 150,
  },
];
