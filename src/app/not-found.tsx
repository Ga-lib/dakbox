import Link from "next/link";
import { Entry } from "@/components/entry";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return <Entry title="Nothing at this address" intro="The page was moved or never existed." below={<Link className="link" href="/">Go to the home page</Link>} />;
}
