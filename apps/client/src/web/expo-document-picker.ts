type PickedAsset = { name: string; uri: string; size: number; file: File };
export async function getDocumentAsync(options: { type?: string; multiple?: boolean } = {}): Promise<{ canceled: boolean; assets: PickedAsset[] }> {
  if (typeof document === "undefined") throw new Error("File selection is unavailable outside a browser.");
  return new Promise(resolve => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = options.type || ".xlsx";
    input.multiple = options.multiple ?? false;
    let settled = false;
    const finish = (assets: PickedAsset[]) => {
      if (settled) return;
      settled = true;
      resolve({ canceled: assets.length === 0, assets });
    };
    input.addEventListener("change", () => {
      const files = Array.from(input.files ?? []);
      finish(files.map(file => ({
        name: file.name,
        uri: URL.createObjectURL(file),
        size: file.size,
        file
      })));
    }, { once: true });
    input.addEventListener("cancel", () => finish([]), { once: true });
    input.click();
  });
}
