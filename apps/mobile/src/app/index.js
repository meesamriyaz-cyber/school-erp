import { Redirect } from "expo-router";
import { useAuth } from "../auth/AuthProvider";
export default function IndexRoute() {
  const { status, schoolPreview } = useAuth();
  if (status === "loading") return null;
  if (status === "authenticated") return <Redirect href="/(app)" />;
  if (schoolPreview?.slug) return <Redirect href={{ pathname: "/(auth)/login", params: { tenantSlug: schoolPreview.slug } }} />;
  return <Redirect href="/(auth)/school" />;
}
