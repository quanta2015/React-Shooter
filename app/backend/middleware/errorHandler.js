class AppError extends Error {
  constructor(errorKey, message, statusCode = 422, details) {
    super(message);
    this.name = "AppError";
    this.errorKey = errorKey;
    this.statusCode = statusCode;
    this.details = details;
  }
}
function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  let status = error.statusCode || error.status || 500;
  let errorKey = error.errorKey || "INTERNAL_ERROR";
  let message = status < 500 ? error.message : "服务器暂时不可用，请稍后重试";
  if (error.code === "ER_DUP_ENTRY") {
    status = 409;
    errorKey = "CONFLICT";
    message = "记录已存在或状态冲突，请刷新后重试";
  }
  if (error.code === "ER_CHECK_CONSTRAINT_VIOLATED" || error.code === "ER_NO_REFERENCED_ROW_2") {
    status = 422;
    errorKey = "INVALID_DATA";
    message = "数据不符合约束";
  }
  res
    .status(status)
    .json({
      code: status,
      message,
      errorKey,
      data: null,
      ...(error.details ? { details: error.details } : {})
    });
}
module.exports = { AppError, errorHandler };
