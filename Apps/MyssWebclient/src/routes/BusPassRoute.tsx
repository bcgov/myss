import { Navigate } from "react-router";

import { useFeatures } from "@/hooks/useFeatures";
import BusPassPage from "@/pages/BusPassPage";
import BusPassV2Page from "@/pages/BusPassV2Page";
import { paths } from "@/routes/paths";

/**
 * `/buspass` (ADR-0012): BusPass switches the page on or off, and BusPassV2
 * picks the form. Flags that cannot be read mean V1, never V2.
 */
export default function BusPassRoute() {
  const { data, isError } = useFeatures();
  if (isError) return <BusPassPage />;
  if (!data) return null;

  if (!data.BusPass) return <Navigate to={paths.home} replace />;
  return data.BusPassV2 ? <BusPassV2Page /> : <BusPassPage />;
}
