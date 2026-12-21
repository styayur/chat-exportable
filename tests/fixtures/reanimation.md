# Fe₃C · 连续等轴化

合成验收示例 · Synthetic data. 边长使用任意单位，仅演示等体积几何变换。初始边长分别为 2、3、4，初始体积为 24。

## 变形路径

range t 0 1 0.01 0

\[ a_0=2 \]

\[ b_0=3 \]

\[ c_0=4 \]

\[
\begin{aligned}
a(t)&=a_0^{1-t}l^t\\
b(t)&=b_0^{1-t}l^t\\
c(t)&=c_0^{1-t}l^t
\end{aligned}
\]

\[ l=\sqrt[3]{a_0b_0c_0},\qquad 0\leq t\leq1 \]

\[ V=a\cdot b\cdot c \]

check V=24

cell a b c

## 端点

当 \(t=0\) 时保留初始边长。当 \(t=1\) 时三边相等，全程 \(V=24\)。
