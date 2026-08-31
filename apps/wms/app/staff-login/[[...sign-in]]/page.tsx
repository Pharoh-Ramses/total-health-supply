import { SignIn } from "@clerk/nextjs";

const staffLoginPath = "/staff-login";

export default function StaffLoginPage() {
  return (
    <div className="flex min-h-full items-center justify-center bg-bg px-6 py-16">
      <SignIn
        routing="path"
        path={staffLoginPath}
        fallbackRedirectUrl="/"
      />
    </div>
  );
}
