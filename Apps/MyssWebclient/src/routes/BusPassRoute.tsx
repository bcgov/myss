import { Navigate } from "react-router";

import { useFeatures } from "@/hooks/useFeatures";
import BusPassPage from "@/pages/BusPassPage";
import BusPassV2Page from "@/pages/BusPassV2Page";
import { paths } from "@/routes/paths";

/**
 * `/buspass` (ADR-0012): the BusPassV2 flag picks the form. On, V2; off, V1
 * while BusPass is on. Flags that cannot be read mean V1, never V2.
 */
export default function BusPassRoute() {
  const { data, isError } = useFeatures();
  if (isError) return <BusPassPage />;
  if (!data) return null;

  if (data.BusPassV2) return <BusPassV2Page />;
  if (data.BusPass) return <BusPassPage />;
  return <Navigate to={paths.home} replace />;
}
