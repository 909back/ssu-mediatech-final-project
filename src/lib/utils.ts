import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Prefix a public/ path with Vite's base so it resolves under a sub-path (GitHub Pages). */
export function asset(path: string) {
  return import.meta.env.BASE_URL + path.replace(/^\//, '')
}
