const response = (res, statusCode = 200, message = null, payload = null) => {
    const success = statusCode >= 200 && statusCode < 400;
    const defaultMessage = success ? 'Success' : 'Internal Server Error';

    return res.status(statusCode).json({
        success,
        message: message || defaultMessage,
        payload
    });
};

export default response;
