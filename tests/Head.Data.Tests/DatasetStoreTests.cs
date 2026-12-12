using Head.Data;

namespace Head.Data.Tests;

public sealed class DatasetStoreTests
{
    [Theory]
    [InlineData(@"C:\Users\x\Downloads\hivinfo.xlsx", "hivinfo.xlsx")]
    [InlineData("/Users/x/Downloads/hivinfo.xlsx", "hivinfo.xlsx")]
    [InlineData(@"\\may-chu\chia-se\du lieu.csv", "du lieu.csv")]
    [InlineData("C:/hon/hop\\tep.csv", "tep.csv")]
    [InlineData("tep.xlsx", "tep.xlsx")]
    public void File_name_never_keeps_a_directory_on_any_os(string input, string expected) =>
        Assert.Equal(expected, DatasetStore.FileNameOnly(input));
}
