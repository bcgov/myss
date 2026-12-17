import { Form } from "@formio/react";
import type {
  FormType,
  JSON as FormioJson,
} from "@formio/react/lib/components/Form";
import { render } from "vitest-browser-react";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@formio/js/dist/formio.form.min.css";
import { registerBcgovComponents } from "./bcgovComponents";
import { withDocumentSection } from "./documentSection";
import type { DocumentUploads, UploadedDocument } from "./documentUploads";
import ReadOnlySpecForm from "./ReadOnlySpecForm";

// The document upload question over a stand-in for the host app's files.

registerBcgovComponents();

const spec = {
  display: "form",
  components: [
    {
      type: "bcgovDocumentUpload",
      key: "proofOfRent",
      label: "Proof of rent",
      input: true,
      validate: { required: true },
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Submit",
      input: true,
    },
  ],
} as unknown as FormType;

function fakeUploads(initial: UploadedDocument[] = []) {
  let files: readonly UploadedDocument[] = initial;
  const listeners = new Set<() => void>();
  const change = (next: readonly UploadedDocument[]) => {
    files = next;
    listeners.forEach((listener) => listener());
  };
  const uploads: DocumentUploads = {
    accept: "application/pdf",
    hint: "PDF only.",
    list: () => files,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    upload: async (questionKey, file) => {
      if (file.name === "bad.pdf") throw new Error("It failed the virus scan.");
      change([...files, { id: file.name, fileName: file.name, questionKey }]);
    },
    remove: async (id) => change(files.filter((file) => file.id !== id)),
  };
  return uploads;
}

async function renderForm(
  documentUploads?: DocumentUploads,
  data: { [key: string]: FormioJson } = {},
) {
  const submissions: Record<string, unknown>[] = [];
  const ready = vi.fn();
  const submission = { data };
  const options = { noAlerts: true, documentUploads };
  const screen = await render(
    <Form
      src={spec}
      options={options}
      submission={submission}
      onFormReady={ready}
      onSubmit={(sent: { data: Record<string, unknown> }) => {
        submissions.push(sent.data);
      }}
    />,
  );
  await vi.waitFor(() => expect(ready).toHaveBeenCalled());
  const question = screen.getByRole("group", { name: /Proof of rent/ });
  await expect.element(question).toBeVisible();
  const submit = () =>
    screen.getByRole("button", { name: "Submit", exact: true }).click();
  const choose = (name: string) =>
    userEvent.upload(
      question.element().querySelector<HTMLInputElement>('input[type="file"]')!,
      new File(["%PDF-"], name, { type: "application/pdf" }),
    );
  return { screen, question, submissions, submit, choose };
}

describe("bcgovDocumentUpload", () => {
  it("is required until a file is uploaded for it, and again once it is removed", async () => {
    const { question, submissions, submit, choose } = await renderForm(
      fakeUploads([{ id: "other", fileName: "other.pdf" }]),
    );

    await submit();
    await expect.element(question).toHaveTextContent("Proof of rent is required");

    await choose("lease.pdf");
    await expect.element(question).toHaveTextContent("lease.pdf uploaded.");
    await expect
      .element(question)
      .not.toHaveTextContent("Proof of rent is required");
    await expect.element(question).not.toHaveTextContent("other.pdf");

    await question.getByRole("button", { name: "Remove lease.pdf" }).click();
    await expect.element(question).toHaveTextContent("lease.pdf removed.");
    await submit();
    await expect.element(question).toHaveTextContent("Proof of rent is required");
    expect(submissions).toHaveLength(0);

    await choose("lease.pdf");
    await expect.element(question).toHaveTextContent("lease.pdf uploaded.");
    await submit();
    await vi.waitFor(() => expect(submissions).toHaveLength(1));
    expect(submissions[0].proofOfRent).toEqual(["lease.pdf"]);
  });

  it("says why a file was refused", async () => {
    const { question, choose } = await renderForm(fakeUploads());

    await choose("bad.pdf");

    await expect
      .element(question)
      .toHaveTextContent("bad.pdf was not uploaded. It failed the virus scan.");
  });

  it("answers with the files there are, not a saved draft's older list", async () => {
    const { submissions, submit } = await renderForm(
      fakeUploads([
        { id: "new", fileName: "new.pdf", questionKey: "proofOfRent" },
      ]),
      { proofOfRent: ["deleted"] },
    );

    await submit();

    await vi.waitFor(() => expect(submissions).toHaveLength(1));
    expect(submissions[0].proofOfRent).toEqual(["new"]);
  });

  it("cannot upload and is not required where the host gives no uploads", async () => {
    const { question, submissions, submit } = await renderForm();

    await expect
      .element(question.getByRole("button", { name: /Upload document/ }))
      .toBeDisabled();
    await submit();

    await vi.waitFor(() => expect(submissions).toHaveLength(1));
  });

  it("reads back as the files, or as their number without access to them", async () => {
    const answers = { proofOfRent: ["a", "b"] };
    const screen = await render(
      <ReadOnlySpecForm spec={spec} answers={answers} />,
    );
    const question = screen.getByRole("group", { name: /Proof of rent/ });
    await expect.element(question).toHaveTextContent("2 documents submitted.");
    await screen.unmount();

    const withFiles = await render(
      <ReadOnlySpecForm
        spec={spec}
        answers={answers}
        documentUploads={fakeUploads([
          { id: "a", fileName: "lease.pdf", questionKey: "proofOfRent" },
        ])}
      />,
    );
    const listed = withFiles.getByRole("group", { name: /Proof of rent/ });
    await expect.element(listed).toHaveTextContent("lease.pdf");
    await expect.element(listed.getByRole("button")).not.toBeInTheDocument();
  });
});

describe("withDocumentSection", () => {
  type Node = { type?: string; key: string; components?: Node[] };
  const doc = (key: string) => ({ type: "bcgovDocumentUpload", key });
  const text = (key: string) => ({ type: "textfield", key });
  const submit = { type: "button", key: "submit", action: "submit" };

  /** The keys of the form as shown, nested ones in brackets. */
  function shown(components: unknown[], display = "form") {
    const outline = (nodes: Node[]): string =>
      nodes
        .map((node) =>
          node.components
            ? `${node.key}[${outline(node.components)}]`
            : node.key,
        )
        .join(" ");
    const section = withDocumentSection({
      display,
      components,
    } as unknown as FormType);
    return (
      section &&
      outline(section.spec.components as unknown as Node[]).replace(
        "myssDocumentSection",
        "docs",
      )
    );
  }

  it("gathers the questions above the submit button", () => {
    expect(
      shown([doc("rent"), text("name"), doc("bank"), text("city"), submit]),
    ).toBe("name city docs[rent bank] submit");
  });

  it("stands alone above the submit button, or at the end without one", () => {
    expect(shown([text("name"), submit])).toBe("name docs[] submit");
    expect(shown([text("name")])).toBe("name docs[]");
  });

  it("goes into the panel or page the questions are on", () => {
    const panel = (key: string, components: unknown[], more = {}) => ({
      type: "panel",
      key,
      components,
      ...more,
    });
    expect(shown([panel("p", [text("a"), doc("rent")]), submit])).toBe(
      "p[a docs[rent]] submit",
    );
    expect(
      shown([panel("p1", [doc("rent")]), panel("p2", [text("a")])], "wizard"),
    ).toBe("p1[docs[rent]] p2[a]");
    expect(shown([panel("p1", []), panel("p2", [text("a")])], "wizard")).toBe(
      "p1[] p2[a docs[]]",
    );
  });

  it("leaves a question in a group with a condition where it is", () => {
    const group = (conditional: unknown) => ({
      type: "panel",
      key: "p",
      conditional,
      components: [doc("rent")],
    });
    expect(shown([group({ show: true, when: "a" }), submit])).toBe(
      "p[rent] docs[] submit",
    );
    expect(shown([group({ conditions: [{}] })], "wizard")).toBeNull();
  });
});
