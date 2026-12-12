"use server";

import { redirect } from "next/navigation";
import { clearSessionCookie } from "./dal";

export async function logoutAction(): Promise<void> {
  await clearSessionCookie();
  redirect("/login");
}
