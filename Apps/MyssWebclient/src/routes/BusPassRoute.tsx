import { Navigate } from "react-router";

import { useFeatures } from "@/hooks/useFeatures";
import BusPassPage from "@/pages/BusPassPage";
import BusPassV2Page from "@/pages/BusPassV2Page";
import { paths } from "@/routes/paths";

/**
 * `/buspass` (ADR-0011): V2 once it is the default (BusPassV2Default) or V1 is
 * off, otherwise V1. Flags that cannot be read mean V1, never V2.
 */
export default function BusPassRoute() {
  const { data, isError } = useFeatures();
  if (isError) return <BusPassPage />;
  if (!data) return null;

  if (data.BusPassV2 && (data.BusPassV2Default || !data.BusPass)) {
    return <BusPassV2Page />;
  }
  if (data.BusPass) return <BusPassPage />;
  return <Navigate to={paths.home} replace />;
}
