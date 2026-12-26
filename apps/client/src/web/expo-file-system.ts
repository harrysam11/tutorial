export class File {
  constructor(private readonly uri: string) {}
  async bytes(): Promise<Uint8Array> {
    const response = await fetch(this.uri);
    if (!response.ok) throw new Error("Could not read the selected local file.");
    return new Uint8Array(await response.arrayBuffer());
  }
}
