import { notFound } from 'next/navigation';

/** The component gallery is for development only; the live site shows 404. */
export default function UiLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === 'production') notFound();
  return children;
}
