export type RenderMode = "app" | "export";

export interface RenderLabels {
  copy: string;
  collapse: string;
  expand: string;
  taskDone: string;
  taskOpen: string;
  codeLabel: string;
  tableLabel: string;
  mermaidLabel: string;
  mermaidError: string;
  attachment: string;
  attachmentUnavailable: string;
  externalImage: string;
  externalImageExport: string;
  loadImage: string;
  imageLoadFailed: string;
  imageBlocked: string;
  mathFallback: string;
}

const ZH: RenderLabels = {
  copy: "复制",
  collapse: "收起",
  expand: "展开",
  taskDone: "已完成",
  taskOpen: "未完成",
  codeLabel: "代码块",
  tableLabel: "表格（可横向滚动）",
  mermaidLabel: "Mermaid 图表",
  mermaidError: "流程图暂时无法渲染，已保留源码。",
  attachment: "附件",
  attachmentUnavailable: "原始文件不可在导出内容中访问",
  externalImage: "外部图片未加载",
  externalImageExport: "外部图片未嵌入（离线文件不会请求网络）",
  loadImage: "加载图片",
  imageLoadFailed: "无法加载图片。请检查链接和网络后重试。",
  imageBlocked: "已阻止不安全的图片地址",
  mathFallback: "公式未能渲染，以下为 LaTeX 源码：",
};

const EN: RenderLabels = {
  copy: "Copy",
  collapse: "Collapse",
  expand: "Expand",
  taskDone: "Completed",
  taskOpen: "Not completed",
  codeLabel: "Code block",
  tableLabel: "Table (scrolls horizontally)",
  mermaidLabel: "Mermaid diagram",
  mermaidError: "Diagram could not be rendered. Its source is preserved.",
  attachment: "Attachment",
  attachmentUnavailable: "Original file is not available in this export",
  externalImage: "External image not loaded",
  externalImageExport: "External image not embedded (offline file makes no network requests)",
  loadImage: "Load image",
  imageLoadFailed: "Could not load the image. Check the link and your connection, then retry.",
  imageBlocked: "Unsafe image address blocked",
  mathFallback: "Formula could not be rendered. LaTeX source follows:",
};

export function getRenderLabels(locale: "zh" | "en"): RenderLabels {
  return locale === "zh" ? ZH : EN;
}
