import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";

// Dán ảnh từ clipboard (chụp màn hình rồi Ctrl/Cmd+V) hoặc kéo-thả file ảnh vào trình soạn bài →
// tự tải lên Thư viện Media (POST /media, cùng đường với nút "Tải ảnh lên" trong MediaPickerModal nên
// được resize WebP + tự chèn watermark nếu bật) rồi chèn ảnh vào đúng vị trí. Kèm phím tắt mở hộp
// chọn ảnh từ thư viện.
//
// Không có extension này, trình duyệt sẽ tự chèn ảnh dán dưới dạng data:base64 thẳng vào HTML bài viết
// (hoặc bỏ qua) — HTML phình to vài MB, không qua thư viện, không có watermark.

export interface ImagePasteOptions {
  // Tải 1 file lên và trả URL tuyệt đối để chèn. Truyền qua options (không import thẳng apiFetch) để
  // RichTextEditor quyết định nguồn lưu trữ + báo trạng thái/lỗi trên UI của nó.
  upload: (file: File) => Promise<string>;
  onOpenMediaPicker: () => void;
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

function imageFiles(list: FileList | null | undefined): File[] {
  return Array.from(list ?? []).filter((f) => IMAGE_TYPES.includes(f.type));
}

export const ImagePaste = Extension.create<ImagePasteOptions>({
  name: "imagePaste",

  addOptions() {
    return {
      upload: async () => {
        throw new Error("ImagePaste: chưa cấu hình upload");
      },
      onOpenMediaPicker: () => {},
    };
  },

  addKeyboardShortcuts() {
    return {
      // Ctrl/Cmd + Shift + I — "Image". Tránh Mod-I (đang là in nghiêng).
      "Mod-Shift-i": () => {
        this.options.onOpenMediaPicker();
        return true;
      },
    };
  },

  addProseMirrorPlugins() {
    const { upload } = this.options;
    const editor = this.editor;

    // Tải lần lượt rồi chèn tất cả trong 1 lệnh tại vị trí `pos` — giống handleMediaSelect ở
    // rich-text-editor.tsx (chèn từng ảnh một thì ảnh sau thay thế ảnh trước do NodeSelection).
    async function uploadAndInsert(files: File[], pos: number | null) {
      const urls: string[] = [];
      for (const file of files) {
        try {
          urls.push(await upload(file));
        } catch {
          // upload() tự báo lỗi lên UI — bỏ qua ảnh lỗi, vẫn chèn các ảnh thành công.
        }
      }
      if (urls.length === 0 || editor.isDestroyed) return;
      const content = urls.map((src) => ({ type: "image", attrs: { src } }));
      const chain = editor.chain().focus();
      if (pos !== null) chain.insertContentAt(pos, content).run();
      else chain.insertContent(content).run();
    }

    return [
      new Plugin({
        key: new PluginKey("imagePaste"),
        props: {
          handlePaste(_view, event) {
            const files = imageFiles(event.clipboardData?.files);
            if (files.length === 0) return false;
            // Clipboard từ trang web khác thường có CẢ html (thẻ <img src="https://...">) lẫn file ảnh —
            // khi đó để Tiptap dán html như bình thường (giữ link ảnh gốc + chữ đi kèm). Chỉ tự tải
            // lên khi clipboard là ảnh thuần (chụp màn hình, copy ảnh từ ứng dụng).
            const html = event.clipboardData?.getData("text/html") ?? "";
            if (html.trim() && !/^<img[^>]*>$/i.test(html.replace(/<\/?(meta|html|body)[^>]*>/gi, "").trim())) {
              return false;
            }
            event.preventDefault();
            void uploadAndInsert(files, null);
            return true;
          },
          handleDrop(view, event, _slice, moved) {
            if (moved) return false; // kéo-thả nội dung ngay trong editor
            const files = imageFiles(event.dataTransfer?.files);
            if (files.length === 0) return false;
            event.preventDefault();
            const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? null;
            void uploadAndInsert(files, pos);
            return true;
          },
        },
      }),
    ];
  },
});
