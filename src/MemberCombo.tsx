import React, { useEffect, useId, useState } from "react";
import {
  memberCaption,
  resolveMember,
  isUninformedMember,
  type Member,
} from "../shared/memberData";
export function MemberCombo({
  value,
  members,
  onChange,
  label,
  invalid = false,
}: {
  value: string;
  members: Member[];
  onChange: (value: string) => void;
  label: string;
  invalid?: boolean;
}) {
  const list = useId(),
    [focused, setFocused] = useState(false),
    [text, setText] = useState(() => memberCaption(value, members));
  useEffect(() => {
    if (!focused) setText(memberCaption(value, members));
  }, [value, members, focused]);
  return (
    <>
      <input
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={focused}
        aria-label={label}
        aria-invalid={invalid}
        list={list}
        value={text}
        placeholder="Busque pelo ID ou nome"
        onFocus={(e) => {
          setFocused(true);
          setText(value ? memberCaption(value, members) : "");
          e.currentTarget.select();
        }}
        onChange={(e) => {
          setText(e.target.value);
          onChange(e.target.value);
        }}
        onBlur={() => {
          const member = resolveMember(text, members);
          const canonical = isUninformedMember(text)
            ? ""
            : (member?.id ?? text.trim());
          setFocused(false);
          setText(memberCaption(canonical, members));
          if (canonical !== value) onChange(canonical);
        }}
      />
      <datalist id={list}>
        <option value="Não informado" />
        {members
          .filter((m) => m.active)
          .map((m) => (
            <option key={m.id} value={m.id + " — " + m.name} />
          ))}
      </datalist>
    </>
  );
}
