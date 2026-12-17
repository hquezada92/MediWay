using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using Amazon.S3.Util;
using Microsoft.Extensions.Options;

namespace MediWay.Infrastructure.Storage;

/// <summary>
/// S3-compatible <see cref="IFileStorage"/> (LocalStack in dev, real S3/MinIO in prod via config).
/// Stores only ciphertext; encryption/decryption happens in the application layer.
/// </summary>
public sealed class S3FileStorage : IFileStorage, IDisposable
{
    private readonly IAmazonS3 _client;
    private readonly FileStorageOptions _options;

    public S3FileStorage(IOptions<FileStorageOptions> options)
    {
        _options = options.Value;

        _client = new AmazonS3Client(
            new BasicAWSCredentials(_options.AccessKey, _options.SecretKey),
            new AmazonS3Config
            {
                ServiceURL = _options.ServiceUrl,
                ForcePathStyle = _options.ForcePathStyle,
            });
    }

    public async Task EnsureBucketAsync(CancellationToken cancellationToken = default)
    {
        var exists = await AmazonS3Util.DoesS3BucketExistV2Async(_client, _options.Bucket);
        if (!exists)
        {
            await _client.PutBucketAsync(new PutBucketRequest { BucketName = _options.Bucket }, cancellationToken);
        }
    }

    public async Task PutAsync(string key, Stream encryptedContent, string contentType, CancellationToken cancellationToken = default)
    {
        await _client.PutObjectAsync(new PutObjectRequest
        {
            BucketName = _options.Bucket,
            Key = key,
            InputStream = encryptedContent,
            ContentType = contentType,
        }, cancellationToken);
    }

    public async Task<Stream> GetAsync(string key, CancellationToken cancellationToken = default)
    {
        var response = await _client.GetObjectAsync(new GetObjectRequest
        {
            BucketName = _options.Bucket,
            Key = key,
        }, cancellationToken);

        return response.ResponseStream;
    }

    public async Task DeleteAsync(string key, CancellationToken cancellationToken = default)
    {
        await _client.DeleteObjectAsync(new DeleteObjectRequest
        {
            BucketName = _options.Bucket,
            Key = key,
        }, cancellationToken);
    }

    public void Dispose() => _client.Dispose();
}
