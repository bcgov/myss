// bcgovDocumentUpload: a question answered with files. The files live on the
// application, each recording the question it answers, and the host app lists,
// uploads and removes them (documentUploads.ts). The answer is the list of
// their ids, kept in step here so Form.io's required rule works; the API
// writes its own list over it on every save and submit.

import type { ReactNode } from "react";

import { DOCUMENT_SECTION_TYPE, documentSectionHintId } from "./documentSection";
import DocumentUploadField from "./DocumentUploadField";
import {
  DOCUMENT_UPLOADS_OPTION,
  type DocumentUploads,
} from "./documentUploads";
import {
  stockComponent,
  withBcgovField,
  type FormioError,
} from "./bcgovField";

const BaseComponent = stockComponent("component");

function sameIds(value: unknown, ids: readonly string[]): boolean {
  return (
    Array.isArray(value) &&
    value.length === ids.length &&
    ids.every((id, index) => value[index] === id)
  );
}

export class BcgovDocumentUploadComponent extends withBcgovField(
  BaseComponent,
) {
  private bcgovStopListening?: () => void;

  static schema(...extend: unknown[]): Record<string, unknown> {
    return (
      BaseComponent as unknown as {
        schema(...extend: unknown[]): Record<string, unknown>;
      }
    ).schema(
      {
        type: "bcgovDocumentUpload",
        key: "documentUpload",
        label: "Document upload",
        input: true,
        // The files stay on the application when the question is hidden.
        clearOnHide: false,
      },
      ...extend,
    );
  }

  static get builderInfo() {
    return {
      title: "Document upload",
      group: "basic",
      icon: "upload",
      schema: BcgovDocumentUploadComponent.schema(),
    };
  }

  get defaultSchema(): Record<string, unknown> {
    return BcgovDocumentUploadComponent.schema();
  }

  get emptyValue(): unknown {
    return [];
  }

  /** The document section this question is in, whose hint covers it. */
  private get bcgovSectionHint(): string | undefined {
    const { parent } = this as unknown as {
      parent?: { id: string; component?: { type?: string } };
    };
    return parent?.component?.type === DOCUMENT_SECTION_TYPE
      ? documentSectionHintId(parent.id)
      : undefined;
  }

  private get bcgovUploads(): DocumentUploads | undefined {
    return this.options[DOCUMENT_UPLOADS_OPTION] as DocumentUploads | undefined;
  }

  /** The ids of this question's files, or undefined when they are not known. */
  private bcgovLinkedIds(): string[] | undefined {
    return this.bcgovUploads
      ?.list()
      ?.filter((doc) => doc.questionKey === this.key)
      .map((doc) => doc.id);
  }

  override attach(element: HTMLElement): Promise<void> {
    const attached = super.attach(element);
    if (!this.bcgovStockRendering && this.options.readOnly !== true) {
      this.bcgovStopListening?.();
      this.bcgovStopListening = this.bcgovUploads?.subscribe(() =>
        this.bcgovSyncAnswer(),
      );
      this.bcgovSyncAnswer();
    }
    return attached;
  }

  override detach(): void {
    this.bcgovStopListening?.();
    this.bcgovStopListening = undefined;
    super.detach();
  }

  private bcgovSyncAnswer(): void {
    const ids = this.bcgovLinkedIds();
    if (ids && !sameIds(this.dataValue, ids)) this.bcgovCommit(ids);
  }

  override setValue(value: unknown, flags?: Record<string, unknown>): boolean {
    // A saved draft's answer may be older than the files. Form.io merges the
    // draft over the form's data once every field is set, so correct it after.
    if (this.bcgovStopListening) {
      queueMicrotask(() => {
        if (this.bcgovStopListening) this.bcgovSyncAnswer();
      });
    }
    return super.setValue(value ?? [], flags);
  }

  override validateComponent(
    data?: unknown,
    row?: unknown,
    flags: Record<string, unknown> = {},
  ): FormioError[] | Promise<FormioError[]> {
    // Where nothing can be uploaded, nothing can be required.
    if (!this.bcgovUploads) return flags.async ? Promise.resolve([]) : [];
    return super.validateComponent(data, row, flags);
  }

  protected renderReact(): ReactNode {
    const props = this.bcgovFieldProps();
    return (
      <DocumentUploadField
        questionKey={this.key}
        label={props.label ?? props["aria-label"] ?? this.key}
        description={props.description}
        isRequired={props.isRequired}
        isDisabled={props.isDisabled}
        isReadOnly={this.options.readOnly === true}
        errorMessage={props.errorMessage}
        name={props.name}
        submittedCount={
          Array.isArray(this.dataValue) ? this.dataValue.length : 0
        }
        uploads={this.bcgovUploads}
        sectionHintId={this.bcgovSectionHint}
      />
    );
  }
}
