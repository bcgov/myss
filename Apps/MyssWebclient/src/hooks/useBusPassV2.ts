import { useMutation } from "@tanstack/react-query";

import { submitBusPassV2 } from "@/api/busPassV2";

// The Bus Pass V2 submit mutation. The spec comes through useFormSpec.

export function useSubmitBusPassV2() {
  return useMutation({ mutationFn: submitBusPassV2 });
}
