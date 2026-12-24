import { expandConditions } from "./conditions";
import { describe, expect, it } from "vitest";

import { ADDRESS_BLOCK_SCHEMA } from "./addressBlock";
import { builderOptions } from "./builderOptions";
import { checkSpec } from "./specImport";
import {
  findDuplicateKeys,
  findInvalidChannelRules,
  findUnknownConditionalTargets,
} from "./specRules";
import { forEachComponent } from "./specWalk";

const form = {
  display: "form",
  components: [
    ADDRESS_BLOCK_SCHEMA,
    { type: "button", key: "submit", label: "Submit", action: "submit", input: true },
  ],
};

describe("the address section", () => {
  it("is offered in the Text entry group", () => {
    expect(builderOptions.builder.text.components.addressSection.schema).toEqual(
      expandConditions(ADDRESS_BLOCK_SCHEMA),
    );
  });

  it("passes the editor's checks in a new form", () => {
    expect(checkSpec(form).problems).toEqual([]);
    expect(findDuplicateKeys(form)).toEqual([]);
    expect(findUnknownConditionalTargets(form)).toEqual([]);
    expect(findInvalidChannelRules(form)).toEqual([]);
  });

  it("points each address lookup at questions in the section", () => {
    const keys = new Set<string>();
    const mappings: Record<string, string>[] = [];
    forEachComponent(form, (component) => {
      if (typeof component.key === "string") keys.add(component.key);
      if (component.type === "bcgovAddressAutocomplete") {
        mappings.push(component.addressFields as Record<string, string>);
      }
    });

    expect(mappings).toEqual([
      { line2: "streetAddress2", city: "city", province: "province", postalCode: "postalCode" },
      {
        line2: "mailingStreetAddress2",
        city: "mailingCity",
        province: "mailingProvince",
        postalCode: "mailingPostalCode",
      },
    ]);
    for (const key of mappings.flatMap((mapping) => Object.values(mapping))) {
      expect(keys).toContain(key);
    }
  });
});
