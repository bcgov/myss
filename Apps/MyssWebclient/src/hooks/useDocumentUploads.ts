import { hashKey, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { DocumentUploads } from "@myss/formio";

import {
  ATTACHMENT_ACCEPT,
  attachmentErrorMessage,
  checkAttachmentFile,
  deleteApplicationAttachment,
  uploadApplicationAttachment,
  type AttachmentPayload,
} from "@/api/attachments";
import { applicationAttachmentsKey } from "@/hooks/useAttachments";
import {
  GENERAL_REFUSAL,
  refusalMessage,
} from "@/widgets/intake/documentRefusal";

/**
 * One application's documents as the form's document upload questions use
 * them. The questions draw in React roots of their own, outside this app's
 * providers, so they read the query cache through this rather than a hook. It
 * loads nothing: ApplicationForm runs the query.
 */
export function useDocumentUploads(applicationId: string): DocumentUploads {
  const queryClient = useQueryClient();
  return useMemo<DocumentUploads>(() => {
    const queryKey = applicationAttachmentsKey(applicationId);
    const queryHash = hashKey(queryKey);
    const refresh = () => queryClient.invalidateQueries({ queryKey });
    return {
      accept: ATTACHMENT_ACCEPT,
      hint: "PDF, PNG or JPEG, up to 5 MB each.",
      list: () => queryClient.getQueryData<AttachmentPayload[]>(queryKey),
      subscribe: (onChange) =>
        queryClient.getQueryCache().subscribe((event) => {
          if (event.type === "updated" && event.query.queryHash === queryHash) {
            onChange();
          }
        }),
      upload: async (questionKey, file) => {
        const keyword = await checkAttachmentFile(file);
        if (keyword) {
          throw new Error(attachmentErrorMessage(keyword) ?? GENERAL_REFUSAL);
        }
        try {
          await uploadApplicationAttachment(applicationId, file, questionKey);
        } catch (reason) {
          throw new Error(refusalMessage(reason), { cause: reason });
        }
        await refresh();
      },
      remove: async (documentId) => {
        try {
          await deleteApplicationAttachment(applicationId, documentId);
        } catch (reason) {
          throw new Error(refusalMessage(reason), { cause: reason });
        } finally {
          await refresh();
        }
      },
    };
  }, [applicationId, queryClient]);
}
