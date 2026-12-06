import type { Metadata } from "next";
import Planner from "@/components/chat/Planner";

export const metadata: Metadata = {
  title: "Plan a trip with AI",
  description: "Tell trip27 where and when. Get flights and stays in one conversation, then book.",
};

export default function PlanPage() {
  return <Planner />;
}
