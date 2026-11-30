import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  getIdDocuments,
  IdDocumentRequestError,
  uploadIdDocument,
  type IdDocumentUploadInput,
} from "@/api/idDocuments";

// React-query hooks for the ID documents panel of a worker override
// application. An upload refreshes the panel and the review screen's
// document list, which lists the same files.

export function idDocumentsKey(applicationId: string) {
  return ["intake", "worker-override", applicationId, "id-documents"] as const;
}

export function useIdDocuments(applicationId: string, enabled = true) {
  return useQuery({
    queryKey: idDocumentsKey(applicationId),
    queryFn: () => getIdDocuments(applicationId),
    enabled,
    // A 4xx (no such application, no role) is an answer, not a fault.
    retry: (failureCount, error) =>
      !(error instanceof IdDocumentRequestError && error.status < 500) &&
      failureCount < 2,
  });
}

export function useUploadIdDocument(applicationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: IdDocumentUploadInput) =>
      uploadIdDocument(applicationId, input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: idDocumentsKey(applicationId),
        }),
        queryClient.invalidateQueries({
          queryKey: ["review", "applications", applicationId, "attachments"],
        }),
      ]);
    },
  });
}
