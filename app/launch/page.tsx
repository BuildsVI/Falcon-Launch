import ClientRoot from "@/components/ClientRoot";

export const metadata = { robots: { index: false, follow: false } };

export default function LaunchPage() {
  return <ClientRoot app="launch" />;
}
