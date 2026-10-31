import { redirect } from "next/navigation";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const target = params.view === "teacher" ? "/teacher" : "/student";
  const query = new URLSearchParams();
  for (const key of ["code", "classroom", "topic"]) {
    const value = params[key];
    if (typeof value === "string") query.set(key, value);
  }
  redirect(target + (query.size ? `?${query}` : ""));
}
