type Fields = Record<string, string>;

/** Who wrote, whatever the website called that field. */
export function sender(data: Fields) {
  const key = ["name", "full_name", "fullname", "your-name", "company", "email", "phone"].find((k) => data[k]?.trim())
    ?? Object.keys(data).find((k) => /name|mail/i.test(k) && data[k].trim());
  return key ? data[key] : "No name";
}

export const preview = (data: Fields) =>
  data.message ?? Object.values(data).toSorted((a, b) => b.length - a.length)[0] ?? "";

/** Opens the owner's mail app with the subject and the customer's words already filled in. */
export function replyLink(data: Fields, formName: string) {
  const key = Object.keys(data).find((k) => /^e-?mail/i.test(k));
  const address = key && data[key].trim();
  if (!address || !/^[^\s@<>?&,;:"]+@[^\s@<>?&,;:"]+$/.test(address)) return null;
  const quote = preview(data).slice(0, 800).split("\n").map((line) => `> ${line}`).join("\r\n");
  const body = `Hello ${sender(data)},\r\n\r\n\r\n\r\nYou wrote:\r\n${quote}`;
  return `mailto:${encodeURIComponent(address).replace("%40", "@")}?subject=${encodeURIComponent(`Re: ${formName}`)}&body=${encodeURIComponent(body)}`;
}
