import { auth, currentUser } from "@clerk/nextjs/server";

export async function getAuthUserId() {
  const { userId } = await auth();
  return userId;
}

export async function getAuthUser() {
  return currentUser();
}

export {
  isStaffAccessConfigured,
  isStaffUser,
} from "./staff";

export async function requireAuthUserId() {
  const { userId, redirectToSignIn } = await auth();

  if (!userId) {
    redirectToSignIn();
  }

  return userId!;
}