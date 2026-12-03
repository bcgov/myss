import { Link } from "react-router";

import BusPassV2Form from "@/widgets/BusPassV2Form";

export default function BusPassV2Page() {
  return (
    <div className="form-page">
      <nav aria-label="Breadcrumb">
        <Link to="/">← Home</Link>
      </nav>
      {/* The form's own title is the page's h1, so none here. */}
      <BusPassV2Form />
    </div>
  );
}
